"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { dayOf, normalizePhone, parseDay } from "@/lib/format";
import { parseMoney } from "@/lib/money";
import { actorWith, requestInfo } from "@/modules/access/session";
import { changed, writeAudit } from "@/modules/system/audit";
import { fail, type ErrorKey, type Result } from "@/modules/system/result";
import { seesDue } from "./access";
import { settle } from "./ledger";
import { toPoisha } from "@/lib/poisha";
import { PAYMENT_METHODS } from "./methods";
import { PurchaseError, savePayment } from "./purchase";

const text = (max: number) => z.string().trim().max(max);
const supplierInput = z.object({
  name: text(120),
  contact: text(120),
  phone: text(40),
  address: text(300),
  note: text(1000),
  /** What we already owed before this system. Only sent by people who may see the due. */
  openingDue: text(20).optional(),
});
export type SupplierInput = z.input<typeof supplierInput>;

export async function saveSupplier(id: string | null, raw: SupplierInput): Promise<Result<{ id: string }>> {
  const actor = await actorWith("suppliers.manage");
  if (!actor) return fail("notAllowed");
  const parsed = supplierInput.safeParse(raw);
  if (!parsed.success) return fail("checkForm");
  const v = parsed.data;
  const fields: Record<string, ErrorKey> = {};
  if (!v.name) fields.name = "required";
  const phone = v.phone ? normalizePhone(v.phone) : null;
  if (v.phone && !phone) fields.phone = "phoneInvalid";
  const opening = seesDue(actor) && v.openingDue !== undefined ? (v.openingDue ? parseMoney(v.openingDue) : "0") : undefined;
  if (opening === null) fields.openingDue = "moneyInvalid";
  if (Object.keys(fields).length) return fail("checkForm", fields);
  const request = await requestInfo();
  const data = { name: v.name, contact: v.contact || null, phone, address: v.address || null, note: v.note || null };

  const result = await db.$transaction(async (tx): Promise<Result<{ id: string }>> => {
    const taken = await tx.supplier.findFirst({ where: { id: { not: id ?? undefined }, name: { equals: v.name, mode: "insensitive" } } });
    if (taken) return fail("checkForm", { name: taken.deletedAt ? "inTrash" : "alreadyUsed" });
    const old = id ? await tx.supplier.findUnique({ where: { id, deletedAt: null } }) : null;
    if (id && !old) return fail("notFound");
    const saved = old ? await tx.supplier.update({ where: { id: old.id }, data }) : await tx.supplier.create({ data });
    const before = await tx.supplierEntry.aggregate({ where: { supplierId: saved.id, refId: saved.id }, _sum: { amount: true } });
    const openingBefore = before._sum.amount ?? new Prisma.Decimal(0);
    if (opening != null)
      await settle(tx, actor, { id: saved.id, label: null, type: "opening" }, saved.id, toPoisha(opening), Boolean(old));
    const after = { ...data, ...(opening != null && { openingDue: new Prisma.Decimal(opening).toString() }) };
    const diff = old
      ? changed<Prisma.InputJsonObject>(
          { name: old.name, contact: old.contact, phone: old.phone, address: old.address, note: old.note, openingDue: openingBefore.toString() },
          after,
        )
      : { after };
    if (diff)
      await writeAudit(tx, actor, request, {
        action: old ? "update" : "create",
        entity: "supplier",
        entityId: saved.id,
        label: saved.name,
        ...diff,
      });
    return { ok: true, id: saved.id };
  });
  if (result.ok) refresh();
  return result;
}

const paymentInput = z.object({
  supplierId: z.string().min(1).max(40),
  purchaseId: z.string().max(40),
  date: z.string().max(10),
  amount: text(20),
  method: z.enum(PAYMENT_METHODS),
  reference: text(60),
  note: text(300),
});
export type PaymentInput = z.input<typeof paymentInput>;

/** Anyone who manages dues can pay. Only the Admin can change a payment afterwards (PRD ADM-01). */
export async function payment(id: string | null, raw: PaymentInput): Promise<Result> {
  const actor = await actorWith("ledgers.manage");
  if (!actor || (id && !actor.isAdmin)) return fail("notAllowed");
  const parsed = paymentInput.safeParse(raw);
  if (!parsed.success) return fail("checkForm");
  const v = parsed.data;
  const fields: Record<string, ErrorKey> = {};
  const amount = parseMoney(v.amount);
  if (!v.amount || amount === "0") fields.amount = "required";
  else if (!amount || !toPoisha(amount)) fields.amount = "moneyInvalid";
  const date = parseDay(v.date);
  if (!date) fields.date = "dateInvalid";
  if (Object.keys(fields).length) return fail("checkForm", fields);
  const request = await requestInfo();
  const show = (p: { date: Date; amount: { toString(): string }; method: string; reference: string | null; note: string | null }) => ({
    amount: p.amount.toString(),
    method: p.method,
    date: dayOf(p.date),
    reference: p.reference,
    note: p.note,
  });
  try {
    await db.$transaction(async (tx) => {
      const { old, payment } = await savePayment(tx, actor, id, {
        supplierId: v.supplierId,
        purchaseId: v.purchaseId || null,
        date: date!,
        amount: amount!,
        method: v.method,
        reference: v.reference || null,
        note: v.note || null,
      });
      const supplier = await tx.supplier.findUniqueOrThrow({ where: { id: payment.supplierId } });
      const diff = old ? changed(show(old), show(payment)) : { after: show(payment) };
      if (diff)
        await writeAudit(tx, actor, request, {
          action: old ? "update" : "create",
          entity: "supplierPayment",
          entityId: payment.id,
          label: supplier.name,
          ...diff,
        });
    });
  } catch (e) {
    if (e instanceof PurchaseError) return fail(e.key);
    throw e;
  }
  refresh();
  return { ok: true };
}
