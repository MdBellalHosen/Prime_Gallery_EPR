import { Prisma, type MovementType, type PairStatus } from "@/generated/prisma/client";
import type { Tx } from "@/lib/db";

type Decimal = Prisma.Decimal;
type Who = { id: string; name: string };

/** Somebody else changed these pairs after the screen was opened. */
export class StockChangedError extends Error {}
/** More pairs would leave than there are. */
export class NotEnoughPairsError extends Error {}

/** PRD 5.3: sellable = available + display. */
export const SELLABLE: PairStatus[] = ["available", "display"];

/** Every status except reserved: those pairs are promised to a customer. */
export const NOT_PROMISED: PairStatus[] = ["available", "display", "damaged", "mismatched", "claim", "repair"];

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

/** The opposite: takes a delivery out of the average again. */
export function averageWithout(pairs: number, average: Decimal | null, gone: number, goneCost: Decimal) {
  if (!average || pairs <= gone) return average;
  const rest = average.times(pairs).minus(goneCost.times(gone)).dividedBy(pairs - gone).toDecimalPlaces(2);
  // After sales in between the old average can be too small to take this out of.
  return rest.isPositive() ? rest : average;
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

type Why = {
  type: MovementType;
  refId?: string;
  refLabel?: string;
  note?: string | null;
  /** Cost of one pair. Only `put` with a cost changes the average. */
  unitCost?: Decimal | null;
};
type Place = { locationId: string; status: PairStatus; pairs: number };
type Shelf = { average: Decimal | null; firstAverage: Decimal | null; places: Place[]; touched: Set<Place>; isNew: boolean };

/**
 * The only way to change stock. `openStock` locks the sizes, so two people cannot take the same pair.
 * Every change becomes a movement, and the balance stays equal to the sum of the movements.
 * Nothing is written before `save`.
 */
export class StockBook {
  private movements: Prisma.StockMovementCreateManyInput[] = [];

  constructor(
    private readonly tx: Tx,
    private readonly who: Who,
    private readonly shelves: Map<string, Shelf>,
    readonly fallbackId: string,
  ) {}

  private shelf(variantId: string) {
    const shelf = this.shelves.get(variantId);
    if (!shelf) throw new StockChangedError();
    return shelf;
  }

  has(variantId: string) {
    return this.shelves.has(variantId);
  }
  isNew(variantId: string) {
    return this.shelf(variantId).isNew;
  }
  total(variantId: string) {
    return this.shelf(variantId).places.reduce((sum, p) => sum + p.pairs, 0);
  }
  at(variantId: string, locationId: string, status: PairStatus) {
    return this.shelf(variantId).places.find((p) => p.locationId === locationId && p.status === status)?.pairs ?? 0;
  }
  /** The rack where most good pairs of this size are, or the default place. */
  home(variantId: string) {
    const best = this.shelf(variantId)
      .places.filter((p) => p.status === "available" && p.pairs > 0)
      .sort((a, b) => b.pairs - a.pairs)[0];
    return best?.locationId ?? this.fallbackId;
  }

  private change(variantId: string, locationId: string, status: PairStatus, pairs: number, why: Why) {
    const shelf = this.shelf(variantId);
    let place = shelf.places.find((p) => p.locationId === locationId && p.status === status);
    if (!place) shelf.places.push((place = { locationId, status, pairs: 0 }));
    place.pairs += pairs;
    shelf.touched.add(place);
    this.movements.push({
      variantId,
      locationId,
      status,
      pairs,
      type: why.type,
      unitCost: why.unitCost ?? shelf.average,
      refId: why.refId,
      refLabel: why.refLabel,
      note: why.note,
      actorId: this.who.id,
      actorName: this.who.name,
    });
  }

  put(variantId: string, locationId: string, status: PairStatus, pairs: number, why: Why) {
    if (pairs <= 0) return;
    const shelf = this.shelf(variantId);
    const before = this.total(variantId);
    this.change(variantId, locationId, status, pairs, why);
    if (why.unitCost) shelf.average = weightedAverage(before, shelf.average, pairs, why.unitCost);
  }

  /** Takes pairs of one status, from `first` if given and then from the fullest rack. Returns where they were. */
  take(variantId: string, status: PairStatus, pairs: number, why: Why, first?: string) {
    let left = pairs;
    const places = this.shelf(variantId)
      .places.filter((p) => p.status === status && p.pairs > 0)
      .sort((a, b) => Number(b.locationId === first) - Number(a.locationId === first) || b.pairs - a.pairs);
    const taken: { locationId: string; pairs: number }[] = [];
    for (const place of places) {
      const now = Math.min(left, place.pairs);
      if (now <= 0) break;
      this.change(variantId, place.locationId, status, -now, why);
      taken.push({ locationId: place.locationId, pairs: now });
      left -= now;
    }
    if (left > 0) throw new NotEnoughPairsError();
    return taken;
  }

  average(variantId: string) {
    return this.shelf(variantId).average;
  }
  /** Pairs that can be sold now. */
  sellable(variantId: string) {
    return this.shelf(variantId).places.filter((p) => SELLABLE.includes(p.status)).reduce((sum, p) => sum + p.pairs, 0);
  }

  /** Takes pairs for a customer: boxes from the rack first, then the pair on display. */
  takeSellable(variantId: string, pairs: number, why: Why) {
    let left = pairs;
    const taken: { locationId: string; pairs: number; status: PairStatus }[] = [];
    for (const status of SELLABLE) {
      const here = this.placesOf(variantId, status).reduce((sum, p) => sum + p.pairs, 0);
      const now = Math.min(left, here);
      if (now > 0) taken.push(...this.take(variantId, status, now, why).map((t) => ({ ...t, status })));
      left -= now;
    }
    if (left > 0) throw new NotEnoughPairsError();
    return taken;
  }

  /** The pair is in the customer's hand, but the system says there is none. Only with "inventory.negative". */
  takeBelowZero(variantId: string, pairs: number, why: Why) {
    const real = Math.min(pairs, Math.max(0, this.sellable(variantId)));
    if (real) this.takeSellable(variantId, real, why);
    if (pairs > real) this.change(variantId, this.home(variantId), "available", real - pairs, why);
  }

  /** Takes pairs from exactly this rack. */
  takeFrom(variantId: string, locationId: string, status: PairStatus, pairs: number, why: Why) {
    if (pairs > this.at(variantId, locationId, status)) throw new NotEnoughPairsError();
    if (pairs > 0) this.change(variantId, locationId, status, -pairs, why);
  }

  placesOf(variantId: string, status: PairStatus) {
    return this.shelf(variantId).places.filter((p) => p.status === status && p.pairs > 0).map((p) => ({ ...p }));
  }

  /** Takes a delivery back out: the pairs, and what they cost. Good pairs first, then those set aside. */
  takeDelivery(variantId: string, pairs: number, cost: Decimal, why: Why, first?: string) {
    const shelf = this.shelf(variantId);
    const average = averageWithout(this.total(variantId), shelf.average, pairs, cost);
    let left = pairs;
    for (const status of NOT_PROMISED) {
      const now = Math.min(left, shelf.places.filter((p) => p.status === status).reduce((sum, p) => sum + Math.max(0, p.pairs), 0));
      if (now > 0) this.take(variantId, status, now, { ...why, unitCost: cost }, first);
      left -= now;
    }
    if (left > 0) throw new NotEnoughPairsError();
    shelf.average = average;
  }

  /** The bill was corrected. Only pairs that are still here get the new cost. */
  correctCost(variantId: string, pairs: number, oldCost: Decimal, newCost: Decimal) {
    const shelf = this.shelf(variantId);
    const here = this.total(variantId);
    if (!shelf.average || here <= 0) return;
    const next = shelf.average
      .plus(newCost.minus(oldCost).times(Math.min(pairs, here)).dividedBy(here))
      .toDecimalPlaces(2);
    if (!next.isNegative()) shelf.average = next;
  }

  /** Writes the opposite of everything that one bill did to this size, rack by rack. */
  async reverse(refId: string, why: Omit<Why, "refId">) {
    const moves = await this.tx.stockMovement.findMany({ where: { refId }, orderBy: { id: "asc" } });
    const open = new Map<string, { m: (typeof moves)[number]; pairs: number }>();
    for (const m of moves) {
      const key = `${m.variantId}|${m.locationId}|${m.status}`;
      open.set(key, { m, pairs: (open.get(key)?.pairs ?? 0) + m.pairs });
    }
    for (const { m, pairs } of open.values())
      if (pairs && this.has(m.variantId)) this.change(m.variantId, m.locationId, m.status, -pairs, { ...why, refId, unitCost: m.unitCost });
  }

  async save() {
    if (this.movements.length) await this.tx.stockMovement.createMany({ data: this.movements });
    for (const [variantId, shelf] of this.shelves) {
      for (const { locationId, status, pairs } of shelf.touched) {
        const key = { variantId, locationId, status };
        await this.tx.stockBalance.upsert({
          where: { variantId_locationId_status: key },
          update: { pairs },
          create: { ...key, pairs },
        });
      }
      if (shelf.average && !shelf.firstAverage?.equals(shelf.average))
        await this.tx.variant.update({ where: { id: variantId }, data: { averageCost: shelf.average } });
      shelf.touched.clear();
      shelf.firstAverage = shelf.average;
    }
    const written = this.movements.length;
    this.movements = [];
    return written;
  }
}

export async function openStock(tx: Tx, who: Who, variantIds: string[]) {
  const ids = [...new Set(variantIds)];
  const shelves = new Map<string, Shelf>();
  if (ids.length) {
    // Always in the same order, so two bookings wait for each other instead of blocking each other.
    await tx.$queryRaw`SELECT id FROM variants WHERE id IN (${Prisma.join(ids)}) ORDER BY id FOR UPDATE`;
    const variants = await tx.variant.findMany({
      where: { id: { in: ids } },
      include: { balances: true, movements: { take: 1, select: { id: true } } },
    });
    for (const v of variants)
      shelves.set(v.id, {
        average: v.averageCost,
        firstAverage: v.averageCost,
        places: v.balances.map(({ locationId, status, pairs }) => ({ locationId, status, pairs })),
        touched: new Set(),
        isNew: !v.movements.length,
      });
  }
  return new StockBook(tx, who, shelves, (await defaultLocation(tx)).id);
}

export type StockEdit = {
  variantId: string;
  /** All pairs of this size the user saw. If that is no longer true, nothing is saved. */
  was: number;
  now: number;
  unitCost: Decimal | null;
};

/** Sets how many pairs of a size there are, from the shoe form or a file. New pairs go where this size already is. */
export async function setStock(tx: Tx, who: Who, edits: StockEdit[]) {
  const changes = edits.filter((e) => e.was !== e.now);
  if (!changes.length) return 0;
  const book = await openStock(tx, who, changes.map((e) => e.variantId));
  for (const { variantId, was, now, unitCost } of changes) {
    if (!book.has(variantId) || book.total(variantId) !== was) throw new StockChangedError();
    const type = book.isNew(variantId) ? "opening" : "adjust";
    if (now > was) book.put(variantId, book.home(variantId), "available", now - was, { type, unitCost });
    else book.take(variantId, "available", was - now, { type });
  }
  await book.save();
  return changes.length;
}
