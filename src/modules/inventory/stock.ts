import { Prisma } from "@/generated/prisma/client";
import type { Tx } from "@/lib/db";

type Decimal = Prisma.Decimal;

export class StockChangedError extends Error {}

/** (old pairs × old cost + new pairs × new cost) ÷ all pairs, PRD section 8. */
export function weightedAverage(oldPairs: number, oldCost: Decimal | null, newPairs: number, newCost: Decimal | null) {
  if (!newCost) return oldCost;
  if (!oldCost || oldPairs <= 0) return newCost;
  return oldCost
    .times(oldPairs)
    .plus(newCost.times(newPairs))
    .dividedBy(oldPairs + newPairs)
    .toDecimalPlaces(2);
}

export async function defaultLocation(tx: Tx) {
  const found = await tx.location.findFirst({ where: { isDefault: true }, orderBy: { id: "asc" } });
  if (found) return found;
  const branch = await tx.branch.upsert({
    where: { nameEn: "Main showroom" },
    update: {},
    create: { nameEn: "Main showroom", nameBn: "প্রধান শোরুম" },
  });
  return tx.location.create({ data: { branchId: branch.id, code: "Store", isDefault: true } });
}

export type StockEdit = {
  variantId: string;
  /** The number the user saw. If it is no longer true, nothing is saved. */
  was: number;
  now: number;
  unitCost: Decimal | null;
};

/**
 * The only way to change stock. Writes a movement for every change and keeps the balance equal to their sum.
 * The variant rows are locked, so two people cannot change the same pair at once.
 */
export async function setStock(tx: Tx, actor: { id: string; name: string }, edits: StockEdit[]) {
  const changes = edits.filter((e) => e.was !== e.now);
  if (!changes.length) return 0;
  const ids = changes.map((e) => e.variantId);
  await tx.$queryRaw`SELECT id FROM variants WHERE id IN (${Prisma.join(ids)}) ORDER BY id FOR UPDATE`;
  const location = await defaultLocation(tx);
  const variants = await tx.variant.findMany({
    where: { id: { in: ids } },
    include: { balances: true, _count: { select: { movements: true } } },
  });

  for (const edit of changes) {
    const variant = variants.find((v) => v.id === edit.variantId);
    const key = { variantId: edit.variantId, locationId: location.id, status: "available" as const };
    const here = variant?.balances.find((b) => b.locationId === location.id && b.status === "available")?.pairs ?? 0;
    if (!variant || here !== edit.was) throw new StockChangedError();
    const pairs = edit.now - edit.was;
    await tx.stockMovement.create({
      data: {
        ...key,
        type: variant._count.movements ? "adjust" : "opening",
        pairs,
        unitCost: pairs > 0 ? edit.unitCost : variant.averageCost,
        actorId: actor.id,
        actorName: actor.name,
      },
    });
    await tx.stockBalance.upsert({
      where: { variantId_locationId_status: key },
      update: { pairs: edit.now },
      create: { ...key, pairs: edit.now },
    });
    if (pairs > 0) {
      const all = variant.balances.reduce((sum, b) => sum + b.pairs, 0);
      await tx.variant.update({
        where: { id: variant.id },
        data: { averageCost: weightedAverage(all, variant.averageCost, pairs, edit.unitCost) },
      });
    }
  }
  return changes.length;
}
