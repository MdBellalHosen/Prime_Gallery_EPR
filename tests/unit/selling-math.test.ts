import { describe, expect, it } from "vitest";
import { fromPoisha, split } from "@/lib/poisha";
import { uuid } from "@/lib/uuid";
import { discountOf, invoiceCode, invoiceNumber, needsApproval, sumCart, type CartSum } from "@/modules/selling/math";
import { readQuery } from "@/modules/selling/query";

const off = { mode: "off", rate: 0 } as const;
const line = (price: number, pairs = 1, discount: CartSum["lines"][number]["discount"] = null) => ({ price: price * 100, pairs, discount });
const taka = (poisha: number) => fromPoisha(poisha).replace(".00", "");

describe("discount", () => {
  it("rounds a percentage to whole taka and never goes below zero", () => {
    expect(discountOf(289000, { kind: "percent", value: 500 })).toBe(14500);
    expect(discountOf(289000, { kind: "percent", value: 750 })).toBe(21700);
    expect(discountOf(50000, { kind: "amount", value: 90000 })).toBe(50000);
    expect(discountOf(50000, { kind: "percent", value: 10000 })).toBe(50000);
    expect(discountOf(50000, null)).toBe(0);
  });

  it("shares a bill discount by value, and the last line takes the rounding", () => {
    expect(split(10000, [1, 1, 1])).toEqual([3333, 3334, 3333]);
    const sum = sumCart({ lines: [line(1000), line(2000), line(33)], discount: { kind: "amount", value: 10000 }, vat: off });
    expect(sum.lines.reduce((x, l) => x + l.billDiscount, 0)).toBe(10000);
    expect(taka(sum.total)).toBe("2933");
    expect(sum.lines.reduce((x, l) => x + l.total, 0)).toBe(sum.total);
  });
});

describe("VAT, PRD section 8", () => {
  const cart = { lines: [line(1000), line(150, 1, { kind: "amount", value: 0 })], discount: null };
  it("on top of the price", () => {
    const sum = sumCart({ ...cart, vat: { mode: "top", rate: 750 } });
    expect([taka(sum.vat), taka(sum.total)]).toEqual(["86.25", "1236.25"]);
  });
  it("inside the price: amount × rate ÷ (100 + rate)", () => {
    const sum = sumCart({ ...cart, vat: { mode: "inside", rate: 1500 } });
    expect([taka(sum.vat), taka(sum.total)]).toEqual(["150", "1150"]);
    expect(sum.lines.map((l) => l.vat).reduce((a, b) => a + b, 0)).toBe(sum.vat);
  });
});

describe("approval", () => {
  const ask = (discount: CartSum["discount"], limit: number, belowMinimum = false, minPrice: number | null = 260000) =>
    needsApproval(sumCart({ lines: [line(2890)], discount, vat: off }), [{ pairs: 1, minPrice }], { limit, belowMinimum });
  it("starts above the limit, not at it", () => {
    expect(ask({ kind: "percent", value: 500 }, 5)).toEqual(["discount"]);
    expect(ask({ kind: "amount", value: 14400 }, 5)).toEqual([]);
    expect(ask({ kind: "amount", value: 100 }, 0)).toEqual(["discount"]);
    expect(ask(null, 0)).toEqual([]);
  });
  it("protects the minimum price", () => {
    expect(ask({ kind: "amount", value: 29000 }, 100)).toEqual([]);
    expect(ask({ kind: "amount", value: 29100 }, 100)).toEqual(["belowMinimum"]);
    expect(ask({ kind: "amount", value: 29100 }, 100, true)).toEqual([]);
    // A minimum above the price itself is a mistake in the shoe, not a discount.
    expect(ask(null, 100, false, 999900)).toEqual([]);
  });
});

describe("codes", () => {
  it("makes a short barcode from an invoice number and back", () => {
    expect(invoiceCode("PG-R1-261217-0042")).toBe("261217010042");
    expect(invoiceNumber("261217010042")).toBe("PG-R1-261217-0042");
    expect(invoiceNumber("8801234567890")).toBe(null);
  });
  it("reads an article and a size from one search", () => {
    expect(readQuery("1042 ৪২")).toMatchObject({ rest: "1042", size: "42" });
    expect(readQuery("42")).toMatchObject({ rest: "", size: "42" });
    expect(readQuery("derby 41.5")).toMatchObject({ rest: "derby", size: "41.5" });
    expect(readQuery("PG-M-1042")).toMatchObject({ rest: "PG-M-1042", size: null });
  });
  it("makes a valid bill key without https", () => expect(uuid()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/));
});
