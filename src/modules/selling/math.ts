import { share, split } from "@/lib/poisha";

/** `percent` is in hundredths: 750 is 7.5%. `amount` is in poisha. */
export type Discount = { kind: "percent" | "amount"; value: number };
export type VatMode = "off" | "inside" | "top";
export type CartSum = {
  lines: { price: number; pairs: number; discount: Discount | null }[];
  discount: Discount | null;
  /** `rate` in hundredths of a percent. */
  vat: { mode: VatMode; rate: number };
};

/** A percentage is rounded to whole taka, because the shop has no poisha. It is never more than the price. */
export function discountOf(base: number, d: Discount | null) {
  if (!d || base <= 0) return 0;
  const amount = d.kind === "percent" ? share(base, d.value, 1_000_000) * 100 : d.value;
  return Math.max(0, Math.min(base, amount));
}

/** PRD section 8. Used while typing and again on the server, where the prices come from the database. */
export function sumCart({ lines, discount, vat }: CartSum) {
  const gross = lines.map((l) => l.price * l.pairs);
  const own = lines.map((l, i) => discountOf(gross[i], l.discount));
  const afterOwn = gross.map((g, i) => g - own[i]);
  const add = (list: number[]) => list.reduce((sum, x) => sum + x, 0);
  const billDiscount = discountOf(add(afterOwn), discount);
  // Shared by value, so a later return gives back the right amount.
  const shares = split(billDiscount, afterOwn);
  const net = afterOwn.map((a, i) => a - shares[i]);
  const netTotal = add(net);
  const rate = vat.mode === "off" ? 0 : vat.rate;
  const vatTotal = vat.mode === "top" ? share(netTotal, rate, 10_000) : share(netTotal, rate, 10_000 + rate);
  const vats = split(vatTotal, net);
  const onTop = vat.mode === "top";
  return {
    pairs: lines.reduce((sum, l) => sum + l.pairs, 0),
    subtotal: add(gross),
    discount: add(own) + billDiscount,
    vat: vatTotal,
    total: netTotal + (onTop ? vatTotal : 0),
    lines: lines.map((l, i) => ({
      discount: own[i],
      billDiscount: shares[i],
      vat: vats[i],
      /** Without VAT on top: this is what is compared with the minimum price. */
      net: net[i],
      total: net[i] + (onTop ? vats[i] : 0),
    })),
  };
}
export type CartTotals = ReturnType<typeof sumCart>;

export type Need = "discount" | "belowMinimum";

/** What a manager must approve. `limit` is the highest discount in % this user may give alone. */
export function needsApproval(sum: CartTotals, cart: { pairs: number; minPrice: number | null }[], may: { limit: number; belowMinimum: boolean }) {
  const needs: Need[] = [];
  if (sum.discount * 100 > sum.subtotal * may.limit) needs.push("discount");
  // Only a discount can bring a price below the minimum, never the normal price itself.
  if (!may.belowMinimum && sum.lines.some((l, i) => l.discount + l.billDiscount > 0 && cart[i].minPrice !== null && l.net < cart[i].minPrice! * cart[i].pairs))
    needs.push("belowMinimum");
  return needs;
}

/** PG-R1-261217-0042 ↔ 261217010042. The short form keeps the barcode readable on 58 mm paper. */
export const invoiceCode = (number: string) => {
  const m = /^PG-R(\d{1,2})-(\d{6})-(\d{4,})$/.exec(number);
  return m ? `${m[2]}${m[1].padStart(2, "0")}${m[3]}` : number;
};
export const invoiceNumber = (code: string) => {
  const m = /^(\d{6})(\d{2})(\d{4})$/.exec(code);
  return m ? `PG-R${Number(m[2])}-${m[1]}-${m[3]}` : null;
};
