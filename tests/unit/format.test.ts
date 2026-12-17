import { describe, expect, it } from "vitest";
import { formatDate, formatDateTime, formatNumber, normalizePhone, toLatinDigits } from "@/lib/format";

describe("numbers", () => {
  it("groups the Bangladeshi way in both languages", () => {
    expect(formatNumber(124500, "en")).toBe("1,24,500");
    expect(formatNumber(124500, "bn")).toBe("১,২৪,৫০০");
  });

  it("reads Bangla digits", () => {
    expect(toLatinDigits("৪২ and 42")).toBe("42 and 42");
  });
});

describe("dates are always Dhaka time", () => {
  const lateEvening = new Date("2026-12-16T18:05:00Z"); // 17 December, 12:05 am in Dhaka

  it("uses the Dhaka day", () => {
    expect(formatDate(lateEvening, "en")).toBe("17 Dec 2026");
    expect(formatDate(lateEvening, "bn")).toBe("১৭ ডিসেম্বর ২০২৬");
  });

  it.each([
    ["2026-12-16T18:05:00Z", "রাত ১২:০৫"],
    ["2026-12-16T22:30:00Z", "ভোর ৪:৩০"],
    ["2026-12-17T00:00:00Z", "সকাল ৬:০০"],
    ["2026-12-17T06:00:00Z", "দুপুর ১২:০০"],
    ["2026-12-17T09:00:00Z", "বিকাল ৩:০০"],
    ["2026-12-17T13:48:00Z", "সন্ধ্যা ৭:৪৮"],
    ["2026-12-17T14:00:00Z", "রাত ৮:০০"],
  ])("names the part of the day in Bangla: %s", (iso, expected) => {
    expect(formatDateTime(new Date(iso), "bn")).toBe(`১৭ ডিসেম্বর ২০২৬, ${expected}`);
  });
});

describe("normalizePhone", () => {
  it.each(["01712345678", "+880 1712-345678", "8801712345678", "০১৭১২৩৪৫৬৭৮", "(017) 12345678"])("accepts %s", (text) => {
    expect(normalizePhone(text)).toBe("01712345678");
  });

  it.each(["", "12345", "01212345678", "017123456789", "owner@example.com"])("refuses %s", (text) => {
    expect(normalizePhone(text)).toBeNull();
  });
});
