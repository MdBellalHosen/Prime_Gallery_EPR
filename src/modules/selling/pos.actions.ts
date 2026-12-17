"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { normalizePhone, toLatinDigits } from "@/lib/format";
import { fromPoisha } from "@/lib/poisha";
import { checkPin, type Approver } from "@/modules/access/pin";
import { actorWith, getActor, requestInfo } from "@/modules/access/session";
import { GENDERS } from "@/modules/catalog/list-kinds";
import { ShiftError } from "@/modules/cash/shift";
import { PAYMENT_METHODS } from "@/modules/purchasing/methods";
import { getShop } from "@/modules/shop/settings";
import { writeAudit } from "@/modules/system/audit";
import { fail, type ErrorKey, type Result } from "@/modules/system/result";
import { addsCustomers, ownSales, seesSales, takesMoney } from "./access";
import { findPair, findShoes, similarShoes, type PosPair, type PosShoe } from "./find";
import { holdBill, recallBill, releaseExpired, type HeldCart } from "./hold";
import type { Need } from "./math";
import type { Filters } from "./query";
import { receiptOf, type ReceiptData } from "./receipt";
import { canApprove, completeSale, priceCart, SellError, voidSale } from "./sell";

const LONG = { timeout: 30_000 };
const id = z.string().min(1).max(40);
const text = (max: number) => z.string().trim().max(max);
const amount = z.number().int().min(0).max(100_000_000_000);

const filterInput = z.object({
  category: z.string().max(40),
  brand: z.string().max(40),
  gender: z.enum(GENDERS).or(z.literal("")),
  size: z.string().max(20),
  colour: z.string().max(40),
  min: z.string().max(10),
  max: z.string().max(10),
});

/** Held pairs whose time is over are free again. The check is cheap, the work is rare. */
async function freeLatePairs() {
  if (await db.heldBill.count({ where: { released: false, heldUntil: { lt: new Date() } } })) await db.$transaction(releaseExpired, LONG);
}

export async function searchShoes(q: string, filters: Filters): Promise<Result<{ shoes: PosShoe[] }>> {
  if (!(await actorWith("pos.access"))) return fail("notAllowed");
  const parsed = filterInput.safeParse(filters);
  if (!parsed.success) return fail("checkForm");
  await freeLatePairs();
  return { ok: true, shoes: await findShoes(db, String(q).slice(0, 100), parsed.data) };
}

export async function moreInSize(articleId: string, size: string): Promise<Result<{ shoes: PosShoe[] }>> {
  if (!(await actorWith("pos.access"))) return fail("notAllowed");
  return { ok: true, shoes: await similarShoes(db, String(articleId), String(size)) };
}

/** The newest stock and price of one size, by id or by a scanned code. */
export async function getPair(find: { id: string } | { code: string }): Promise<Result<{ pair: PosPair; shoe: PosShoe }>> {
  if (!(await actorWith("pos.access"))) return fail("notAllowed");
  await freeLatePairs();
  const found = await findPair(db, "id" in find ? { id: String(find.id) } : { code: String(find.code).slice(0, 60) });
  return found ? { ok: true, ...found } : fail("codeUnknown");
}

export type PosCustomer = { id: string; name: string; phone: string };

export async function findCustomers(q: string): Promise<Result<{ customers: PosCustomer[] }>> {
  if (!(await actorWith("pos.access"))) return fail("notAllowed");
  const words = toLatinDigits(String(q)).trim().slice(0, 60);
  if (words.length < 2) return { ok: true, customers: [] };
  const digits = words.replace(/\D/g, "");
  const customers = await db.customer.findMany({
    where: {
      deletedAt: null,
      OR: [{ name: { contains: words, mode: "insensitive" } }, ...(digits.length > 2 ? [{ phone: { contains: digits.replace(/^880/, "0") } }] : [])],
    },
    orderBy: { name: "asc" },
    take: 6,
    select: { id: true, name: true, phone: true },
  });
  return { ok: true, customers };
}

/** Name and mobile are enough at the counter. An old customer with this number is simply found again. */
export async function addCustomer(raw: { name: string; phone: string }): Promise<Result<{ customer: PosCustomer }>> {
  const actor = await getActor();
  if (!actor || !addsCustomers(actor)) return fail("notAllowed");
  const name = String(raw.name).trim().slice(0, 120);
  const phone = normalizePhone(String(raw.phone));
  const fields: Record<string, ErrorKey> = {};
  if (!name) fields.name = "required";
  if (!phone) fields.phone = "phoneInvalid";
  if (Object.keys(fields).length) return fail("checkForm", fields);
  const request = await requestInfo();
  const select = { id: true, name: true, phone: true };
  const old = await db.customer.findUnique({ where: { phone: phone! }, select: { ...select, deletedAt: true } });
  if (old?.deletedAt) return fail("checkForm", { phone: "inTrash" });
  if (old) return { ok: true, customer: { id: old.id, name: old.name, phone: old.phone } };
  const customer = await db.$transaction(async (tx) => {
    const made = await tx.customer.create({ data: { name, phone: phone! }, select });
    await writeAudit(tx, actor, request, { action: "create", entity: "customer", entityId: made.id, label: name, after: { name, phone } });
    return made;
  });
  return { ok: true, customer };
}

const discountInput = z.object({ kind: z.enum(["percent", "amount"]), value: amount }).nullable();
const cartInput = z.object({
  lines: z
    .array(z.object({ variantId: id, pairs: z.number().int().min(1).max(999), discount: discountInput, belowZero: z.boolean().optional() }))
    .min(1)
    .max(200),
  discount: discountInput,
  customerId: id.nullable(),
  salespersonId: id.nullable(),
  note: text(300).nullable(),
});
const sellInput = cartInput.extend({
  key: z.uuid(),
  total: amount,
  payments: z.array(z.object({ method: z.enum(PAYMENT_METHODS), amount, reference: text(60).nullable() })).max(6),
  cashReceived: amount.nullable(),
  approval: z.object({ userId: id, pin: z.string().max(8) }).nullable(),
});
export type CartInput = z.input<typeof cartInput>;
export type SaleInput = z.input<typeof sellInput>;
/** `needs` tells which approval is missing, and `variantId` which size is the problem. */
export type SellFailure = { ok: false; error: ErrorKey; needs?: Need[]; variantId?: string };

function explain(e: unknown): SellFailure {
  if (e instanceof SellError) return { ok: false, error: e.key, ...e.detail };
  if (e instanceof ShiftError) return { ok: false, error: e.key };
  if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2003") return fail("listChanged");
  throw e;
}

/** Before payment: does a manager have to approve this bill? Says what, but never why in numbers (PRD POS-11). */
export async function checkCart(raw: CartInput): Promise<{ ok: true; needs: Need[]; total: number } | SellFailure> {
  const actor = await getActor();
  if (!actor || !takesMoney(actor)) return fail("notAllowed");
  const parsed = cartInput.safeParse(raw);
  if (!parsed.success) return fail("checkForm");
  try {
    const { needs, sum } = await db.$transaction(async (tx) => priceCart(tx, actor, await getShop(), parsed.data));
    return { ok: true, needs, total: sum.total };
  } catch (e) {
    return explain(e);
  }
}

export async function approvers(needs: Need[]): Promise<Result<{ people: { id: string; name: string }[] }>> {
  if (!(await actorWith("pos.access"))) return fail("notAllowed");
  const users = await db.user.findMany({
    where: { active: true, deletedAt: null, pinHash: { not: null } },
    include: { role: { include: { permissions: true } } },
    orderBy: { name: "asc" },
  });
  const able = users.filter((u) => canApprove({ isAdmin: u.role.isAdmin, permissions: new Set(u.role.permissions.map((p) => p.permission)) }, needs));
  return { ok: true, people: able.map((u) => ({ id: u.id, name: u.name })) };
}

async function readApproval(approval: { userId: string; pin: string } | null, needs: Need[], about: string): Promise<Approver | null | SellFailure> {
  if (!approval) return null;
  const actor = (await getActor())!;
  const request = await requestInfo();
  const who = await checkPin(approval.userId, toLatinDigits(approval.pin), request.ip);
  if (typeof who === "string" || (needs.length && !canApprove(who, needs))) {
    await writeAudit(db, actor, request, { action: "approve.refused", entity: "sale", label: about });
    return { ok: false, error: typeof who === "string" ? who : "approverCannot" };
  }
  return who;
}

/** Checks the PIN before the payment window opens, so the customer is not kept waiting with money in hand. */
export async function testApproval(approval: { userId: string; pin: string }, needs: Need[]): Promise<{ ok: true } | SellFailure> {
  if (!(await actorWith("pos.access"))) return fail("notAllowed");
  const who = await readApproval({ userId: String(approval.userId), pin: String(approval.pin) }, needs, "");
  return who && "ok" in who ? who : { ok: true };
}

export async function sell(raw: SaleInput): Promise<{ ok: true; receipt: ReceiptData } | SellFailure> {
  const actor = await getActor();
  if (!actor || !takesMoney(actor)) return fail("notAllowed");
  const parsed = sellInput.safeParse(raw);
  if (!parsed.success) return fail("checkForm");
  const { approval, ...input } = parsed.data;
  const approver = await readApproval(approval, [], fromPoisha(input.total));
  if (approver && "ok" in approver) return approver;
  const request = await requestInfo();
  const rules = await getShop();
  await freeLatePairs();
  try {
    const result = await db.$transaction(async (tx) => {
      const done = await completeSale(tx, actor, rules, { ...input, note: input.note || null }, approver);
      if (done.needs.length && approver)
        await writeAudit(tx, approver, request, {
          action: "approve",
          entity: "sale",
          entityId: done.sale.id,
          label: done.sale.number,
          after: { discount: done.sale.discount.toString(), total: done.sale.total.toString(), cashier: actor.name },
        });
      return done.sale.id;
    }, LONG);
    return { ok: true, receipt: await receiptOf(db, result) };
  } catch (e) {
    // The same bill sent twice at the same moment: the second one gets the first receipt.
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      const first = await db.sale.findUnique({ where: { key: input.key } });
      if (first) return { ok: true, receipt: await receiptOf(db, first.id) };
    }
    return explain(e);
  }
}

export async function hold(raw: CartInput): Promise<{ ok: true } | SellFailure> {
  const actor = await actorWith("pos.access");
  if (!actor) return fail("notAllowed");
  const parsed = cartInput.safeParse(raw);
  if (!parsed.success) return fail("checkForm");
  const shop = await getShop();
  await freeLatePairs();
  try {
    await db.$transaction((tx) => holdBill(tx, actor, shop, shop.holdMinutes, parsed.data), LONG);
  } catch (e) {
    return explain(e);
  }
  refresh();
  return { ok: true };
}

export type Recalled = Omit<HeldCart, "lines"> & { lines: (HeldCart["lines"][number] & { pair: PosPair })[]; customer: PosCustomer | null; gone: number };

export async function recall(heldId: string): Promise<{ ok: true; bill: Recalled } | SellFailure> {
  if (!(await actorWith("pos.access"))) return fail("notAllowed");
  try {
    const { cart, customerId } = await db.$transaction((tx) => recallBill(tx, String(heldId)), LONG);
    const customer = customerId ? await db.customer.findUnique({ where: { id: customerId, deletedAt: null }, select: { id: true, name: true, phone: true } }) : null;
    const lines: Recalled["lines"] = [];
    for (const line of cart.lines) {
      const found = await findPair(db, { id: line.variantId });
      if (found) lines.push({ ...line, pair: found.pair });
    }
    refresh();
    return { ok: true, bill: { ...cart, lines, customer, gone: cart.lines.length - lines.length } };
  } catch (e) {
    return explain(e);
  }
}

/** Held bills are drafts. Removing them only frees their pairs. */
export async function dropHeld(heldIds: string[]): Promise<{ ok: true } | SellFailure> {
  if (!(await actorWith("pos.access"))) return fail("notAllowed");
  const ids = z.array(id).min(1).max(200).safeParse(heldIds);
  if (!ids.success) return fail("checkForm");
  for (const heldId of ids.data) {
    try {
      await db.$transaction((tx) => recallBill(tx, heldId), LONG);
    } catch (e) {
      if (!(e instanceof SellError && e.key === "notFound")) throw e;
    }
  }
  refresh();
  return { ok: true };
}

/** Every print after the first one says "Duplicate" (PRD POS-16). */
export async function countPrint(saleId: string): Promise<Result> {
  const actor = await getActor();
  if (!actor || !seesSales(actor)) return fail("notAllowed");
  await db.sale.updateMany({ where: { id: String(saleId) }, data: { prints: { increment: 1 } } });
  refresh();
  return { ok: true };
}

export async function lastReceipt(): Promise<Result<{ receipt: ReceiptData }>> {
  const actor = await getActor();
  if (!actor || !takesMoney(actor)) return fail("notAllowed");
  const last = await db.sale.findFirst({ where: { cashierId: actor.id, ...ownSales(actor) }, orderBy: { at: "desc" } });
  return last ? { ok: true, receipt: await receiptOf(db, last.id) } : fail("notFound");
}

export async function voidBill(saleId: string, reason: string): Promise<Result> {
  const actor = await actorWith("sales.void");
  if (!actor) return fail("notAllowed");
  const why = String(reason).trim().slice(0, 300);
  if (!why) return fail("checkForm", { reason: "required" });
  const request = await requestInfo();
  try {
    await db.$transaction(async (tx) => {
      const sale = await voidSale(tx, actor, String(saleId), why);
      await writeAudit(tx, actor, request, {
        action: "void",
        entity: "sale",
        entityId: sale.id,
        label: sale.number,
        before: { total: sale.total.toString(), orderPairs: sale.pairs },
        after: { reason: why },
      });
    }, LONG);
  } catch (e) {
    const { error } = explain(e);
    return fail(error);
  }
  refresh();
  return { ok: true };
}
