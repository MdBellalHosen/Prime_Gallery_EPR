"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { db, type Tx } from "@/lib/db";
import { dayOf, parseDay } from "@/lib/format";
import { parseMoney } from "@/lib/money";
import { getActor, requestInfo, type Actor } from "@/modules/access/session";
import { PHOTO_MAX_BYTES, removePhotoFiles, storePhoto } from "@/modules/catalog/photo-files";
import { NotEnoughPairsError } from "@/modules/inventory/stock";
import { changed, writeAudit, type AuditEntry } from "@/modules/system/audit";
import { fail, type ErrorKey, type Result } from "@/modules/system/result";
import { buys, editsPurchase, pays, receives, sendsBack } from "./access";
import { toPoisha } from "@/lib/poisha";
import { PAYMENT_METHODS } from "./methods";
import { closeRest, createReturn, PurchaseError, receivePurchase, savePayment, savePurchase, undoReceipt, type PurchaseCell } from "./purchase";
import { loadShoes, type OrderShoe } from "./shoes";

const LONG = { timeout: 60_000 };
const id = z.string().min(1).max(40);
const text = (max: number) => z.string().trim().max(max);
const pairs = z.number().int().min(1).max(99_999);

const input = z.object({
  supplierId: z.string().max(40),
  reference: text(60),
  date: text(10),
  discount: text(20),
  vat: text(20),
  transport: text(20),
  transportInBill: z.boolean(),
  note: text(1000),
  shoes: z
    .array(z.object({ articleId: id, unitCost: text(20), cells: z.array(z.object({ colourId: id, sizeId: id, pairs })).max(2000) }))
    .max(200),
  /** Only for a new purchase. */
  paid: z.object({ amount: text(20), method: z.enum(PAYMENT_METHODS), reference: text(60) }).optional(),
});
export type PurchaseInput = z.input<typeof input>;

function explain(e: unknown) {
  if (e instanceof NotEnoughPairsError) return fail("pairsGone");
  if (e instanceof PurchaseError) return e.key === "discountHigh" ? fail("checkForm", { discount: e.key }) : fail(e.key);
  // A supplier, shoe or rack was removed for good while the form was open.
  if (e instanceof Prisma.PrismaClientKnownRequestError && (e.code === "P2003" || e.code === "P2002")) return fail("listChanged");
  throw e;
}

/** Runs one change of a purchase with its audit line, all or nothing. */
async function run<T extends object>(
  actor: Actor,
  work: (tx: Tx) => Promise<{ audit: AuditEntry | AuditEntry[]; result: T }>,
): Promise<Result<T>> {
  const request = await requestInfo();
  try {
    const result = await db.$transaction(async (tx) => {
      const done = await work(tx);
      for (const entry of [done.audit].flat()) await writeAudit(tx, actor, request, entry);
      return done.result;
    }, LONG);
    refresh();
    return { ok: true, ...result };
  } catch (e) {
    return explain(e);
  }
}

const labelOf = (p: { number: string; supplier: { name: string } }) => `${p.number} (${p.supplier.name})`;
type Shown = {
  supplier: { name: string };
  reference: string | null;
  date: Date;
  pairs: number;
  total: Prisma.Decimal;
  discount: Prisma.Decimal;
  vat: Prisma.Decimal;
  transport: Prisma.Decimal;
  note: string | null;
};
const show = (p: Shown) => ({
  supplier: p.supplier.name,
  reference: p.reference,
  date: dayOf(p.date),
  orderPairs: p.pairs,
  discount: p.discount.toString(),
  vat: p.vat.toString(),
  transport: p.transport.toString(),
  total: p.total.toString(),
  note: p.note,
});

export async function storePurchase(purchaseId: string | null, raw: PurchaseInput): Promise<Result<{ id: string }>> {
  const actor = await getActor();
  if (!actor || !buys(actor)) return fail("notAllowed");
  const parsed = input.safeParse(raw);
  if (!parsed.success) return fail("checkForm");
  const v = parsed.data;
  const fields: Record<string, ErrorKey> = {};
  if (!v.supplierId) fields.supplierId = "required";
  const date = parseDay(v.date);
  if (!date) fields.date = "dateInvalid";
  const money = (name: string, value: string) => {
    const amount = value ? parseMoney(value) : "0";
    if (amount === null) fields[name] = "moneyInvalid";
    return amount ?? "0";
  };
  const discount = money("discount", v.discount);
  const vat = money("vat", v.vat);
  const transport = money("transport", v.transport);
  const paid = v.paid ? money("paid", v.paid.amount) : "0";
  const cells = v.shoes.flatMap((s): PurchaseCell[] => {
    if (!s.cells.length) return [];
    if (!s.unitCost) fields[`cost.${s.articleId}`] = "required";
    const unitCost = money(`cost.${s.articleId}`, s.unitCost);
    return s.cells.map((c) => ({ articleId: s.articleId, unitCost, ...c }));
  });
  if (!cells.length) fields.shoes = "chooseShoes";
  if (new Set(cells.map((c) => `${c.articleId}|${c.colourId}|${c.sizeId}`)).size !== cells.length) fields.shoes = "listChanged";
  if (toPoisha(paid) && !pays(actor)) return fail("notAllowed");
  if (Object.keys(fields).length) return fail("checkForm", fields);

  if (purchaseId) {
    const old = await db.purchase.findUnique({ where: { id: purchaseId, deletedAt: null } });
    if (!old) return fail("notFound");
    if (!editsPurchase(actor, old)) return fail("purchaseLocked");
  }
  return run(actor, async (tx) => {
    const data = {
      supplierId: v.supplierId,
      reference: v.reference || null,
      date: date!,
      discount,
      vat,
      transport,
      transportInBill: v.transportInBill,
      note: v.note || null,
    };
    const { old, purchase } = await savePurchase(tx, actor, purchaseId, data, cells);
    // It may have been received between the check above and the lock.
    if (old && !editsPurchase(actor, old)) throw new PurchaseError("listChanged");
    const diff = old ? changed(show(old), show(purchase)) : { after: show(purchase) };
    const audit: AuditEntry[] = [
      { action: old ? "update" : "create", entity: "purchase", entityId: purchase.id, label: labelOf(purchase), ...diff },
    ];
    if (!old && v.paid && toPoisha(paid)) {
      const { payment } = await savePayment(tx, actor, null, {
        supplierId: v.supplierId,
        purchaseId: purchase.id,
        date: date!,
        amount: paid,
        method: v.paid.method,
        reference: v.paid.reference || null,
        note: null,
      });
      audit.push({
        action: "create",
        entity: "supplierPayment",
        entityId: payment.id,
        label: labelOf(purchase),
        after: { amount: payment.amount.toString(), method: payment.method },
      });
    }
    return { audit, result: { id: purchase.id } };
  });
}

const arrivalInput = z.array(z.object({ lineId: id, pairs, locationId: id })).min(1).max(2000);

export async function receive(purchaseId: string, raw: z.input<typeof arrivalInput>): Promise<Result<{ receiptId: string; pairs: number }>> {
  const actor = await getActor();
  if (!actor || !receives(actor)) return fail("notAllowed");
  const parsed = arrivalInput.safeParse(raw);
  if (!parsed.success || new Set(parsed.data.map((a) => a.lineId)).size !== parsed.data.length) return fail("chooseShoes");
  return run(actor, async (tx) => {
    const { purchase, receipt, pairs } = await receivePurchase(tx, actor, purchaseId, parsed.data);
    return {
      audit: { action: "receive", entity: "purchase", entityId: purchaseId, label: labelOf(purchase), after: { orderPairs: pairs } },
      result: { receiptId: receipt.id, pairs },
    };
  });
}

export async function undoDelivery(receiptId: string): Promise<Result> {
  const actor = await getActor();
  if (!actor?.isAdmin) return fail("notAllowed");
  return run(actor, async (tx) => {
    const { purchase, pairs } = await undoReceipt(tx, actor, String(receiptId));
    return {
      audit: { action: "receive.undo", entity: "purchase", entityId: purchase.id, label: labelOf(purchase), before: { orderPairs: pairs } },
      result: {},
    };
  });
}

export async function closeOrder(purchaseId: string): Promise<Result> {
  const actor = await getActor();
  if (!actor || !buys(actor)) return fail("notAllowed");
  return run(actor, async (tx) => {
    const { purchase, pairs } = await closeRest(tx, actor, String(purchaseId));
    return {
      audit: {
        action: "order.close",
        entity: "purchase",
        entityId: purchase.id,
        label: labelOf(purchase),
        before: { orderPairs: purchase.pairs },
        after: { orderPairs: purchase.pairs - pairs },
      },
      result: {},
    };
  });
}

const returnInput = z.object({
  date: text(10),
  reason: text(300),
  fromStatus: z.enum(["available", "damaged", "mismatched", "claim"]),
  lines: z.array(z.object({ lineId: id, pairs, credit: text(20) })).max(2000),
});
export type ReturnInput = z.input<typeof returnInput>;

export async function sendBack(purchaseId: string, raw: ReturnInput): Promise<Result> {
  const actor = await getActor();
  if (!actor || !sendsBack(actor)) return fail("notAllowed");
  const parsed = returnInput.safeParse(raw);
  if (!parsed.success) return fail("checkForm");
  const v = parsed.data;
  const fields: Record<string, ErrorKey> = {};
  const date = parseDay(v.date);
  if (!date) fields.date = "dateInvalid";
  if (!v.reason) fields.reason = "required";
  if (!v.lines.length || new Set(v.lines.map((l) => l.lineId)).size !== v.lines.length) fields.shoes = "chooseShoes";
  const lines = v.lines.map((l) => {
    const credit = parseMoney(l.credit || "0");
    if (credit === null) fields[`credit.${l.lineId}`] = "moneyInvalid";
    return { ...l, credit: credit ?? "0" };
  });
  if (Object.keys(fields).length) return fail("checkForm", fields);
  const result = await run(actor, async (tx) => {
    const { purchase, made, pairs } = await createReturn(tx, actor, String(purchaseId), {
      date: date!,
      reason: v.reason,
      fromStatus: v.fromStatus,
      lines,
    });
    return {
      audit: {
        action: "create",
        entity: "supplierReturn",
        entityId: made.id,
        label: `${made.number} (${purchase.supplier.name})`,
        after: { purchase: purchase.number, orderPairs: pairs, amount: made.amount.toString(), reason: v.reason },
      },
      result: {},
    };
  });
  return !result.ok && result.error === "pairsGone" ? fail("notEnoughPairs") : result;
}

/** Shoes for the purchase form. A barcode finds its shoe at once. */
export async function findShoes(q: string): Promise<Result<{ shoes: OrderShoe[] }>> {
  const actor = await getActor();
  if (!actor || !buys(actor)) return fail("notAllowed");
  return { ok: true, shoes: await loadShoes({ q: String(q).trim().slice(0, 100) }) };
}

export async function addBillPhoto(purchaseId: string, form: FormData): Promise<Result> {
  const actor = await getActor();
  if (!actor || !buys(actor)) return fail("notAllowed");
  const file = form.get("photo");
  if (!(file instanceof File) || !file.size) return fail("photoInvalid");
  if (file.size > PHOTO_MAX_BYTES) return fail("photoTooBig");
  const purchase = await db.purchase.findUnique({ where: { id: String(purchaseId), deletedAt: null }, include: { supplier: true } });
  if (!purchase) return fail("notFound");
  let key: string;
  try {
    key = await storePhoto(Buffer.from(await file.arrayBuffer()), "bill");
  } catch {
    return fail("photoInvalid");
  }
  const result = await run(actor, async (tx) => {
    await tx.purchase.update({ where: { id: purchase.id }, data: { billPhoto: key } });
    return {
      audit: { action: "update", entity: "purchase", entityId: purchase.id, label: labelOf(purchase), after: { billPhoto: true } },
      result: {},
    };
  });
  if (purchase.billPhoto) await removePhotoFiles([purchase.billPhoto]);
  return result;
}

export async function removeBillPhoto(purchaseId: string): Promise<Result> {
  const actor = await getActor();
  if (!actor || !buys(actor)) return fail("notAllowed");
  const purchase = await db.purchase.findUnique({ where: { id: String(purchaseId), deletedAt: null }, include: { supplier: true } });
  if (!purchase?.billPhoto) return fail("notFound");
  const result = await run(actor, async (tx) => {
    await tx.purchase.update({ where: { id: purchase.id }, data: { billPhoto: null } });
    return {
      audit: { action: "update", entity: "purchase", entityId: purchase.id, label: labelOf(purchase), after: { billPhoto: false } },
      result: {},
    };
  });
  await removePhotoFiles([purchase.billPhoto]);
  return result;
}

