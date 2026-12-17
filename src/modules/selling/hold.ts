import type { Prisma } from "@/generated/prisma/client";
import type { Tx } from "@/lib/db";
import { fromPoisha } from "@/lib/poisha";
import { openStock } from "@/modules/inventory/stock";
import type { Discount } from "./math";
import { priceCart, SellError, type CartLine, type Seller, type SellRules } from "./sell";

export type HeldCart = { lines: CartLine[]; discount: Discount | null; salespersonId: string | null; note: string | null };
export type HoldInput = HeldCart & { customerId: string | null };

const pairsOf = (cart: HeldCart) => cart.lines.map((l) => l.variantId);

/** Puts a bill aside and reserves its pairs (PRD POS-15). */
export async function holdBill(tx: Tx, who: Seller, rules: SellRules, minutes: number, { customerId, ...cart }: HoldInput) {
  const { sum } = await priceCart(tx, who, rules, cart);
  const held = await tx.heldBill.create({
    data: {
      cart: cart as Prisma.InputJsonObject,
      pairs: sum.pairs,
      total: fromPoisha(sum.total),
      customerId,
      note: cart.note,
      heldUntil: new Date(Date.now() + minutes * 60_000),
      actorId: who.id,
      actorName: who.name,
    },
  });
  const book = await openStock(tx, who, pairsOf(cart));
  for (const l of cart.lines) {
    if (book.sellable(l.variantId) < l.pairs) throw new SellError("soldOut", { variantId: l.variantId });
    const why = { type: "hold" as const, refId: held.id };
    for (const t of book.takeSellable(l.variantId, l.pairs, why)) book.put(l.variantId, t.locationId, "reserved", t.pairs, why);
  }
  await book.save();
  return held;
}

async function release(tx: Tx, held: { id: string; actorId: string; actorName: string; cart: Prisma.JsonValue }) {
  const book = await openStock(tx, { id: held.actorId, name: held.actorName }, pairsOf(held.cart as unknown as HeldCart));
  await book.reverse(held.id, { type: "hold" });
  await book.save();
}

/** Opens a held bill again. Its pairs are free for a moment, until it is paid or held once more. */
export async function recallBill(tx: Tx, id: string) {
  await tx.$queryRaw`SELECT id FROM held_bills WHERE id = ${id} FOR UPDATE`;
  const held = await tx.heldBill.findUnique({ where: { id } });
  if (!held) throw new SellError("notFound");
  if (!held.released) await release(tx, held);
  await tx.heldBill.delete({ where: { id } });
  return { cart: held.cart as unknown as HeldCart, customerId: held.customerId };
}

/** After the time is over the pairs can be sold to others. The bill itself stays in the list. */
export async function releaseExpired(tx: Tx) {
  const late = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM held_bills WHERE NOT released AND held_until < now() AT TIME ZONE 'UTC' FOR UPDATE SKIP LOCKED`;
  for (const { id } of late) {
    await release(tx, await tx.heldBill.findUniqueOrThrow({ where: { id } }));
    await tx.heldBill.update({ where: { id }, data: { released: true } });
  }
  return late.length;
}
