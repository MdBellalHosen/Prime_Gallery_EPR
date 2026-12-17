import type { SupplierEntryType } from "@/generated/prisma/client";
import type { Tx } from "@/lib/db";
import { fromPoisha, toPoisha } from "@/lib/poisha";

type Who = { id: string; name: string };
type Document = { id: string; label: string | null; type: SupplierEntryType };

/**
 * Makes the ledger lines of one document add up to `amount` for this supplier, by writing only the difference.
 * So create, edit, delete and restore all use the same step, and old lines never change.
 */
export async function settle(tx: Tx, who: Who, doc: Document, supplierId: string, amount: number, correction: boolean) {
  const booked = await tx.supplierEntry.groupBy({ by: ["supplierId"], where: { refId: doc.id }, _sum: { amount: true } });
  const now = new Map(booked.map((b) => [b.supplierId, toPoisha(b._sum.amount ?? "0")]));
  // After a change of supplier, the old one gets the opposite line.
  for (const id of new Set([...now.keys(), supplierId])) {
    const difference = (id === supplierId ? amount : 0) - (now.get(id) ?? 0);
    if (difference)
      await tx.supplierEntry.create({
        data: {
          supplierId: id,
          type: doc.type,
          amount: fromPoisha(difference),
          refId: doc.id,
          refLabel: doc.label,
          correction,
          actorId: who.id,
          actorName: who.name,
        },
      });
  }
}

/** What we owe each supplier, in poisha. Below zero: we paid in advance. */
export async function dues(tx: Tx, ids?: string[]) {
  const rows = await tx.supplierEntry.groupBy({
    by: ["supplierId"],
    where: ids && { supplierId: { in: ids } },
    _sum: { amount: true },
  });
  return new Map(rows.map((r) => [r.supplierId, toPoisha(r._sum.amount ?? "0")]));
}
