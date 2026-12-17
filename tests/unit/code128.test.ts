import { describe, expect, it } from "vitest";
import { code128Bars, code128Symbols } from "@/lib/code128";

describe("Code 128", () => {
  it("puts digits two by two, so our barcodes stay short", () => {
    // Start C, 20 00 00 00 01, check, Stop. Check: (105 + 20×1 + 1×5) mod 103 = 27.
    expect(code128Symbols("2000000001")).toEqual([105, 20, 0, 0, 0, 1, 27, 106]);
    expect(code128Bars("2000000001").width).toBe(7 * 11 + 13);
  });

  it("changes between letters and digits", () => {
    // The standard's well-known example: "Wikipedia" in set B has check symbol 88.
    expect(code128Symbols("Wikipedia")).toEqual([104, 55, 73, 75, 73, 80, 69, 68, 73, 65, 88, 106]);
    expect(code128Symbols("AB1234").slice(0, 6)).toEqual([104, 33, 34, 99, 12, 34]);
    expect(code128Symbols("12345").slice(0, 5)).toEqual([104, 17, 99, 23, 45]);
  });

  it("refuses letters a scanner cannot read", () => {
    expect(() => code128Symbols("জুতা")).toThrow();
  });
});
