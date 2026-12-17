import { Prisma } from "@/generated/prisma/client";
import type { Tx } from "@/lib/db";
import { openStock } from "@/modules/inventory/stock";
import { settle } from "./ledger";
import { fromPoisha, toPoisha } from "@/lib/poisha";
import { sumBill } from "./math";

type Who = { id: string; name: string };
const money = (poisha: number) => new Prisma.Decimal(fromPoisha(poisha));

type Priced = {
  discount: Prisma.Decimal;
  vat: Prisma.Decimal;
  transport: Prisma.Decimal;
  transportInBill: boolean;
  lines: { pairs: number; unitCost: Prisma.Decimal }[];
};

export const billOf = (p: Priced) =>
  sumBill({
    discount: toPoisha(p.discount),
    vat: toPoisha(p.vat),
    transport: toPoisha(p.transport),
    transportInBill: p.transportInBill,
    lines: p.lines.map((l) => ({ pairs: l.pairs, unitCost: toPoisha(l.unitCost) })),
  });

/** Pairs already booked for these documents, by `document|variant`. */
async function booked(tx: Tx, refIds: string[]) {
  const rows = await tx.stockMovement.groupBy({ by: ["refId", "variantId"], where: { refId: { in: refIds } }, _sum: { pairs: true } });
  return new Map(rows.map((r) => [`${r.refId}|${r.variantId}`, r._sum.pairs ?? 0]));
}

/**
 * Makes stock, cost and the supplier's due match what is written in the purchase.
 * Receiving, editing, undoing, deleting and restoring only change the purchase and then call this.
 */
export async function syncPurchase(tx: Tx, who: Who, id: string, correction = true) {
  await tx.$queryRaw`SELECT id FROM purchases WHERE id = ${id} FOR UPDATE`;
  const p = await tx.purchase.findUniqueOrThrow({
    where: { id },
    include: { lines: true, receipts: { orderBy: { at: "asc" }, include: { lines: true } } },
  });
  const bill = billOf(p);
  const line = new Map(p.lines.map((l) => [l.id, l]));
  const done = await booked(tx, p.receipts.map((r) => r.id));
  const racks = new Set((await tx.location.findMany({ where: { deletedAt: null }, select: { id: true } })).map((l) => l.id));
  const book = await openStock(tx, who, p.lines.flatMap((l) => l.variantId ?? []));
  const received: { pairs: number; unitCost: number }[] = [];

  for (const receipt of p.receipts) {
    const counts = !p.deletedAt && !receipt.undoneAt;
    for (const r of receipt.lines) {
      const { variantId, unitCost } = line.get(r.purchaseLineId)!;
      const cost = money(bill.landed(toPoisha(unitCost)));
      if (!receipt.undoneAt) received.push({ pairs: r.pairs, unitCost: toPoisha(unitCost) });
      // The shoe may be deleted for good. Its stock went with it.
      if (variantId && book.has(variantId)) {
        const has = done.get(`${receipt.id}|${variantId}`) ?? 0;
        const want = counts ? r.pairs : 0;
        const why = { type: "receive" as const, refId: receipt.id, refLabel: p.number };
        if (want > has)
          book.put(variantId, racks.has(r.locationId) ? r.locationId : book.fallbackId, "available", want - has, { ...why, unitCost: cost });
        else if (want < has) book.takeDelivery(variantId, has - want, r.landedCost, why, r.locationId);
        else if (want && !cost.equals(r.landedCost)) book.correctCost(variantId, want, r.landedCost, cost);
      }
      if (!cost.equals(r.landedCost))
        await tx.receiptLine.update({
          where: { receiptId_purchaseLineId: { receiptId: receipt.id, purchaseLineId: r.purchaseLineId } },
          data: { landedCost: cost },
        });
    }
  }
  await book.save();
  const due = p.deletedAt || !received.length ? 0 : bill.billed(received);
  await settle(tx, who, { id, label: p.number, type: "purchase" }, p.supplierId, due, correction);
  await tx.purchase.update({
    where: { id },
    data: { pairs: bill.pairs, receivedPairs: received.reduce((sum, r) => sum + r.pairs, 0), total: money(bill.total) },
  });
}

/** The same for a return: the pairs leave, and the due goes down. */
export async function syncReturn(tx: Tx, who: Who, id: string, correction = true) {
  const r = await tx.supplierReturn.findUniqueOrThrow({ where: { id }, include: { lines: { include: { purchaseLine: true } } } });
  const done = await booked(tx, [id]);
  const out = await tx.stockMovement.findMany({ where: { refId: id, pairs: { lt: 0 } }, orderBy: { id: "desc" } });
  const book = await openStock(tx, who, r.lines.flatMap((l) => l.purchaseLine.variantId ?? []));
  for (const l of r.lines) {
    const { variantId } = l.purchaseLine;
    if (!variantId || !book.has(variantId)) continue;
    const change = (r.deletedAt ? 0 : -l.pairs) - (done.get(`${id}|${variantId}`) ?? 0);
    const why = { type: "supplierReturn" as const, refId: id, refLabel: r.number };
    const last = out.find((m) => m.variantId === variantId);
    if (change < 0) book.take(variantId, r.fromStatus, -change, why);
    else if (change > 0)
      book.put(variantId, last?.locationId ?? book.fallbackId, r.fromStatus, change, { ...why, unitCost: last?.unitCost });
  }
  await book.save();
  await settle(tx, who, { id, label: r.number, type: "return" }, r.supplierId, r.deletedAt ? 0 : -toPoisha(r.amount), correction);
}

export async function syncPayment(tx: Tx, who: Who, id: string, correction = true) {
  const p = await tx.supplierPayment.findUniqueOrThrow({ where: { id } });
  await settle(tx, who, { id, label: p.method, type: "payment" }, p.supplierId, p.deletedAt ? 0 : -toPoisha(p.amount), correction);
}
