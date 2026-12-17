import { describe, expect, it } from "vitest";
import { rackCodes } from "@/modules/inventory/racks";
import { fromPoisha, toPoisha } from "@/lib/poisha";
import { sumBill } from "@/modules/purchasing/math";

const bill = (more: Partial<Parameters<typeof sumBill>[0]> = {}) =>
  sumBill({ lines: [{ pairs: 36, unitCost: 150000 }], discount: 0, vat: 0, transport: 0, transportInBill: true, ...more });

describe("poisha", () => {
  it.each([
    ["1500", 150000],
    ["1500.5", 150050],
    ["0.05", 5],
    ["-12.30", -1230],
  ])("%s", (text, amount) => {
    expect(toPoisha(text)).toBe(amount);
    expect(toPoisha(fromPoisha(amount))).toBe(amount);
  });
});

describe("the bill of a purchase", () => {
  it("shares transport over every pair (PRD PUR-05)", () => {
    const b = bill({ transport: 72000 });
    expect(b.total).toBe(5472000);
    expect(b.landed(150000)).toBe(152000);
  });

  it("leaves transport paid to someone else out of the supplier's bill, not out of the cost", () => {
    const b = bill({ transport: 72000, transportInBill: false });
    expect(b.total).toBe(5400000);
    expect(b.landed(150000)).toBe(152000);
  });

  it("shares discount and VAT by value", () => {
    const b = bill({ lines: [{ pairs: 10, unitCost: 100000 }, { pairs: 10, unitCost: 300000 }], discount: 400000 });
    expect([b.landed(100000), b.landed(300000)]).toEqual([90000, 270000]);
    expect(b.charged(100000)).toBe(90000);
  });

  it("gives the rounding to the last delivery", () => {
    const b = bill({ lines: [{ pairs: 3, unitCost: 10001 }], vat: 1 });
    const first = b.billed([{ pairs: 1, unitCost: 10001 }]);
    expect(first).toBe(10001);
    expect(b.billed([{ pairs: 3, unitCost: 10001 }])).toBe(30004);
  });

  it("works for free shoes and large amounts", () => {
    expect(bill({ lines: [{ pairs: 10, unitCost: 0 }], transport: 1000 }).landed(0)).toBe(100);
    expect(bill({ lines: [{ pairs: 99999, unitCost: 99999999 }], discount: 12345678 }).billed([{ pairs: 50000, unitCost: 99999999 }])).toBe(4999993777099);
    expect(bill({ lines: [] }).total).toBe(0);
  });
});

describe("racks", () => {
  it("names every shelf of a zone", () => {
    expect(rackCodes("Store", 2, 2)).toEqual(["Store-R1-S1", "Store-R1-S2", "Store-R2-S1", "Store-R2-S2"]);
    expect(rackCodes("Showroom", 0, 0)).toEqual(["Showroom"]);
    expect(rackCodes("Store", 2, 0)).toEqual(["Store-R1", "Store-R2"]);
  });
});
