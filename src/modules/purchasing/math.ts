import { share } from "@/lib/poisha";

/** The sums of a purchase, shared by the screen and the server. All money in poisha. */
export type BillLine = { pairs: number; unitCost: number };
export type Bill = { lines: BillLine[]; discount: number; vat: number; transport: number; transportInBill: boolean };

export function sumBill({ lines, discount, vat, transport, transportInBill }: Bill) {
  const subtotal = lines.reduce((sum, l) => sum + l.pairs * l.unitCost, 0);
  const pairs = lines.reduce((sum, l) => sum + l.pairs, 0);
  const extra = vat - discount;
  const total = subtotal + extra + (transportInBill ? transport : 0);
  /** What the supplier charges for one pair: discount and VAT follow the value. */
  const charged = (unitCost: number) => unitCost + (subtotal ? share(extra, unitCost, subtotal) : share(extra, 1, pairs));
  return {
    subtotal,
    pairs,
    total,
    charged,
    /** What one pair really costs the shop: transport is the same for every pair (PRD PUR-05). */
    landed: (unitCost: number) => Math.max(0, charged(unitCost) + share(transport, 1, pairs)),
    /** The part of the bill that is due after these pairs have arrived. The last delivery takes the rounding. */
    billed(received: BillLine[]) {
      const count = received.reduce((sum, l) => sum + l.pairs, 0);
      if (count === pairs) return total;
      const value = received.reduce((sum, l) => sum + l.pairs * l.unitCost, 0);
      return subtotal ? share(total, value, subtotal) : share(total, count, pairs);
    },
  };
}
