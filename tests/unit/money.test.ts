import { describe, expect, it } from "vitest";
import { Prisma } from "@/generated/prisma/client";
import { formatMoney, parseMoney, parsePairs } from "@/lib/money";
import { weightedAverage } from "@/modules/inventory/stock";

const D = (value: string | number) => new Prisma.Decimal(value);

describe("money", () => {
  it.each([
    ["2890", "2890"],
    ["২,৮৯০", "2890"],
    ["৳ 1,24,500.50", "1,24,500.50".replace(/,/g, "")],
  ])("reads %s", (text, value) => expect(parseMoney(text)).toBe(value));

  it.each(["", "-5", "1.234", "abc", "12e3", "1234567890"])("refuses %j", (text) => expect(parseMoney(text)).toBeNull());

  it("shows both languages", () => {
    expect(formatMoney("2890", "en")).toBe("৳2,890");
    expect(formatMoney("124500", "bn")).toBe("৳১,২৪,৫০০");
    expect(formatMoney("99.5", "en")).toBe("৳99.50");
    expect(formatMoney("-400", "en")).toBe("−৳400");
  });

  it("reads whole pairs only", () => {
    expect([parsePairs(""), parsePairs("১২"), parsePairs("3")]).toEqual([0, 12, 3]);
    expect([parsePairs("1.5"), parsePairs("-1"), parsePairs("x")]).toEqual([null, null, null]);
  });
});

describe("weighted average cost", () => {
  it("matches the example in PRD section 8", () => {
    expect(weightedAverage(4, D(1500), 8, D(1650))!.toString()).toBe("1600");
  });

  it("starts with the first known cost and keeps it when a cost is missing", () => {
    expect(weightedAverage(0, null, 5, D(900))!.toString()).toBe("900");
    expect(weightedAverage(5, D(900), 5, null)!.toString()).toBe("900");
  });
});
