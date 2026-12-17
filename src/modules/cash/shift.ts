import { Prisma } from "@/generated/prisma/client";
import type { Tx } from "@/lib/db";
import { fromPoisha, toPoisha } from "@/lib/poisha";

type Who = { id: string; name: string };
type Db = Pick<Tx, "register" | "shift" | "salePayment" | "cashMovement">;

export class ShiftError extends Error {
  constructor(readonly key: "shiftOpen" | "noShift" | "notAllowed") {
    super(key);
  }
}

/** One counter for now (PRD section 15). The table is ready for more. */
export const defaultRegister = (tx: Pick<Tx, "register">) => tx.register.upsert({ where: { code: "R1" }, update: {}, create: { code: "R1" } });

export const openShiftOf = (tx: Db) => tx.shift.findFirst({ where: { closedAt: null, register: { code: "R1" } }, include: { register: true } });

/** Keeps a sale and the counting of the drawer from crossing each other. */
export async function lockOpenShift(tx: Tx) {
  await tx.$queryRaw`SELECT id FROM shifts WHERE closed_at IS NULL FOR UPDATE`;
  const shift = await openShiftOf(tx);
  if (!shift) throw new ShiftError("noShift");
  return shift;
}

export async function openShift(tx: Tx, who: Who, openingCash: string, note: string | null) {
  const register = await defaultRegister(tx);
  try {
    return await tx.shift.create({ data: { registerId: register.id, openedById: who.id, openedByName: who.name, openingCash, note } });
  } catch (e) {
    // The database allows one open drawer per counter.
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") throw new ShiftError("shiftOpen");
    throw e;
  }
}

/** Expected cash, PRD section 8: opening + cash sales + cash in − cash out. In poisha. */
export async function cashOf(tx: Db, shift: { id: string; openingCash: Prisma.Decimal }) {
  const [sales, moves] = await Promise.all([
    tx.salePayment.aggregate({ where: { method: "cash", sale: { shiftId: shift.id, status: "completed" } }, _sum: { amount: true } }),
    tx.cashMovement.groupBy({ by: ["direction"], where: { shiftId: shift.id }, _sum: { amount: true } }),
  ]);
  const of = (direction: "in" | "out") => toPoisha(moves.find((m) => m.direction === direction)?._sum.amount ?? "0");
  const parts = { opening: toPoisha(shift.openingCash), sales: toPoisha(sales._sum.amount ?? "0"), in: of("in"), out: of("out") };
  return { ...parts, expected: parts.opening + parts.sales + parts.in - parts.out };
}

/** The count closes the shift at once. Only then is the expected cash shown, so nobody can count towards it (PRD ACC-03). */
export async function closeShift(tx: Tx, who: Who & { all: boolean }, notes: Record<string, number>) {
  const shift = await lockOpenShift(tx);
  if (shift.openedById !== who.id && !who.all) throw new ShiftError("notAllowed");
  const { expected } = await cashOf(tx, shift);
  const counted = Object.entries(notes).reduce((sum, [note, count]) => sum + Number(note) * count * 100, 0);
  return tx.shift.update({
    where: { id: shift.id },
    data: { closedAt: new Date(), closedByName: who.name, notes, countedCash: fromPoisha(counted), expectedCash: fromPoisha(expected) },
  });
}
