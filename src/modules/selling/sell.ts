import type { PaymentMethod } from "@/generated/prisma/client";
import type { Tx } from "@/lib/db";
import { dayOf } from "@/lib/format";
import { fromPoisha, toPoisha } from "@/lib/poisha";
import { can, type Access } from "@/modules/access/permissions";
import { lockOpenShift } from "@/modules/cash/shift";
import { openStock } from "@/modules/inventory/stock";
import { needsApproval, sumCart, type Discount, type Need, type VatMode } from "./math";

export type Seller = Access & { id: string; name: string; maxDiscount: number };
export type SellRules = { vatMode: string; vatRate: { toString(): string }; paymentMethods: string[]; referenceMethods: string[] };

export class SellError extends Error {
  constructor(
    readonly key: "soldOut" | "shoeGone" | "priceChanged" | "approvalNeeded" | "paymentWrong" | "referenceNeeded" | "voided" | "shiftClosed" | "notFound",
    readonly detail: { variantId?: string; needs?: Need[] } = {},
  ) {
    super(key);
  }
}

export type CartLine = { variantId: string; pairs: number; discount: Discount | null; belowZero?: boolean };
export type SellInput = {
  key: string;
  lines: CartLine[];
  discount: Discount | null;
  /** The total the cashier saw, in poisha. If a price has changed since then, nothing is sold. */
  total: number;
  customerId: string | null;
  salespersonId: string | null;
  payments: { method: PaymentMethod; amount: number; reference: string | null }[];
  cashReceived: number | null;
  note: string | null;
};

export const limitOf = (who: Seller) => (can(who, "discount.approve") ? 100 : can(who, "discount.apply") ? who.maxDiscount : 0);
const vatOf = (rules: SellRules) => ({ mode: rules.vatMode as VatMode, rate: toPoisha(rules.vatRate) });

/** Prices always come from the database. The browser only says which sizes and how many. */
export async function priceCart(tx: Tx, who: Seller, rules: SellRules, cart: { lines: CartLine[]; discount: Discount | null }) {
  const variants = await tx.variant.findMany({
    where: { id: { in: cart.lines.map((l) => l.variantId) } },
    include: { size: true, articleColour: { include: { colour: true, article: true } } },
  });
  const lines = cart.lines.map((line) => {
    const variant = variants.find((v) => v.id === line.variantId);
    const article = variant?.articleColour.article;
    if (!variant || !article?.active || article.deletedAt) throw new SellError("shoeGone", { variantId: line.variantId });
    return {
      ...line,
      variant,
      article,
      price: toPoisha(variant.salePrice ?? article.salePrice),
      minPrice: article.minPrice ? toPoisha(article.minPrice) : null,
    };
  });
  const sum = sumCart({ lines, discount: cart.discount, vat: vatOf(rules) });
  const needs = needsApproval(sum, lines, { limit: limitOf(who), belowMinimum: can(who, "price.belowMinimum") });
  return { lines, sum, needs };
}

export const canApprove = (who: Access, needs: Need[]) =>
  needs.every((need) => can(who, need === "discount" ? "discount.approve" : "price.belowMinimum"));

async function nextInvoice(tx: Tx, register: { id: string; code: string }) {
  const day = dayOf(new Date());
  const [{ last }] = await tx.$queryRaw<{ last: number }[]>`
    INSERT INTO invoice_counters (register_id, day, last) VALUES (${register.id}, ${day}::date, 1)
    ON CONFLICT (register_id, day) DO UPDATE SET last = invoice_counters.last + 1
    RETURNING last`;
  return `PG-${register.code}-${day.slice(2).replaceAll("-", "")}-${String(last).padStart(4, "0")}`;
}

/** Sale, payment and stock in one transaction, with the sizes locked (PRD 10.2). */
export async function completeSale(tx: Tx, who: Seller, rules: SellRules, input: SellInput, approvedBy: { name: string } & Access | null) {
  const again = await tx.sale.findUnique({ where: { key: input.key } });
  if (again) return { sale: again, needs: [] as Need[], repeated: true };
  const shift = await lockOpenShift(tx);
  const { lines, sum, needs } = await priceCart(tx, who, rules, input);
  if (sum.total !== input.total) throw new SellError("priceChanged");
  if (needs.length && !(approvedBy && canApprove(approvedBy, needs))) throw new SellError("approvalNeeded", { needs });

  const paid = input.payments.reduce((total, p) => total + p.amount, 0);
  const cash = input.payments.filter((p) => p.method === "cash").reduce((total, p) => total + p.amount, 0);
  if (paid !== sum.total || input.payments.some((p) => p.amount <= 0 || !rules.paymentMethods.includes(p.method))) throw new SellError("paymentWrong");
  if (input.cashReceived !== null && input.cashReceived < cash) throw new SellError("paymentWrong");
  if (input.payments.some((p) => rules.referenceMethods.includes(p.method) && !p.reference)) throw new SellError("referenceNeeded");

  const salesperson = input.salespersonId
    ? await tx.user.findUnique({ where: { id: input.salespersonId, deletedAt: null, active: true } })
    : null;
  const book = await openStock(tx, who, lines.map((l) => l.variantId));
  const number = await nextInvoice(tx, shift.register);
  const sale = await tx.sale.create({
    data: {
      number,
      key: input.key,
      shiftId: shift.id,
      customerId: input.customerId,
      cashierId: who.id,
      cashierName: who.name,
      salespersonId: salesperson?.id,
      salespersonName: salesperson?.name,
      pairs: sum.pairs,
      subtotal: fromPoisha(sum.subtotal),
      discount: fromPoisha(sum.discount),
      vatMode: rules.vatMode,
      vatRate: rules.vatMode === "off" ? "0" : rules.vatRate.toString(),
      vat: fromPoisha(sum.vat),
      total: fromPoisha(sum.total),
      cashReceived: cash ? fromPoisha(input.cashReceived ?? cash) : null,
      approvedByName: needs.length ? approvedBy!.name : null,
      note: input.note,
      payments: { create: input.payments.map((p) => ({ ...p, amount: fromPoisha(p.amount) })) },
      lines: {
        create: lines.map((l, sort) => ({
          variantId: l.variantId,
          sort,
          articleNumber: l.article.number,
          nameEn: l.article.nameEn,
          nameBn: l.article.nameBn,
          colourEn: l.variant.articleColour.colour.nameEn,
          colourBn: l.variant.articleColour.colour.nameBn,
          sizeLabel: l.variant.size.label,
          sku: l.variant.sku,
          pairs: l.pairs,
          price: fromPoisha(l.price),
          discount: fromPoisha(sum.lines[sort].discount),
          billDiscount: fromPoisha(sum.lines[sort].billDiscount),
          vat: fromPoisha(sum.lines[sort].vat),
          total: fromPoisha(sum.lines[sort].total),
          unitCost: book.average(l.variantId),
        })),
      },
    },
  });
  for (const l of lines) {
    const why = { type: "sale" as const, refId: sale.id, refLabel: number };
    if (book.sellable(l.variantId) >= l.pairs) book.takeSellable(l.variantId, l.pairs, why);
    else if (l.belowZero && can(who, "inventory.negative")) book.takeBelowZero(l.variantId, l.pairs, why);
    else throw new SellError("soldOut", { variantId: l.variantId });
  }
  await book.save();
  return { sale, needs, repeated: false };
}

/**
 * Takes a bill back completely: the pairs return to their racks and the payment no longer counts.
 * After the drawer is counted only the Admin can do it (PRD ADM-07).
 */
export async function voidSale(tx: Tx, who: Seller, id: string, reason: string) {
  await tx.$queryRaw`SELECT id FROM sales WHERE id = ${id} FOR UPDATE`;
  const sale = await tx.sale.findUnique({ where: { id }, include: { shift: true, lines: true } });
  if (!sale) throw new SellError("notFound");
  if (sale.status === "void") throw new SellError("voided");
  // Waits for a drawer that is being counted at this moment.
  await tx.$queryRaw`SELECT id FROM shifts WHERE id = ${sale.shiftId} FOR UPDATE`;
  const { closedAt } = await tx.shift.findUniqueOrThrow({ where: { id: sale.shiftId } });
  if (closedAt && !who.isAdmin) throw new SellError("shiftClosed");
  const book = await openStock(tx, who, sale.lines.flatMap((l) => l.variantId ?? []));
  await book.reverse(sale.id, { type: "void", refLabel: sale.number, note: reason });
  await book.save();
  if (closedAt) await tx.shift.update({ where: { id: sale.shiftId }, data: { changedAfter: true } });
  return tx.sale.update({ where: { id }, data: { status: "void", voidedAt: new Date(), voidedByName: who.name, voidReason: reason } });
}
