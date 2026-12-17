/**
 * The sums of a purchase, shared by the screen and the server.
 * Money here is a whole number of poisha, so there are no floating point errors.
 */
export function toPoisha(value: string | { toString(): string }) {
  const [taka, poisha = ""] = value.toString().replace("-", "").split(".");
  const amount = Number(taka) * 100 + Number(poisha.padEnd(2, "0").slice(0, 2));
  return value.toString().startsWith("-") ? -amount : amount;
}

export function fromPoisha(amount: number) {
  const n = Math.abs(amount);
  return `${amount < 0 ? "-" : ""}${Math.trunc(n / 100)}.${String(n % 100).padStart(2, "0")}`;
}

/** a × b ÷ c, rounded to the nearest poisha. */
function share(a: number, b: number, c: number) {
  if (!c) return 0;
  const top = BigInt(Math.abs(a)) * BigInt(b);
  const result = Number((top * BigInt(2) + BigInt(c)) / (BigInt(2) * BigInt(c)));
  return a < 0 ? -result : result;
}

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
