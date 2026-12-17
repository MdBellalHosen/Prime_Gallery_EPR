import type { Locale } from "@/i18n/config";
import { toLatinDigits } from "./format";

/**
 * Money travels as text with at most two decimals and is stored as DECIMAL.
 * It never becomes a floating point number, except for showing it.
 */
export function parseMoney(text: string) {
  const clean = toLatinDigits(text).replace(/[৳,\s]/g, "");
  return /^\d{1,9}(\.\d{1,2})?$/.test(clean) ? clean : null;
}

const INTL: Record<Locale, string> = { en: "en-IN", bn: "bn-BD" };

/** ৳2,890 and ৳২,৮৯০. Poisha only when there is some. */
export function formatMoney(value: string | number | { toString(): string }, locale: Locale) {
  const amount = Number(value.toString());
  const digits = Number.isInteger(amount) ? 0 : 2;
  const text = new Intl.NumberFormat(INTL[locale], { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(
    Math.abs(amount),
  );
  return `${amount < 0 ? "−" : ""}৳${text}`;
}

/** A whole number of pairs from a number box. Empty means 0. */
export function parsePairs(text: string) {
  const clean = toLatinDigits(text).trim();
  if (!clean) return 0;
  return /^\d{1,5}$/.test(clean) ? Number(clean) : null;
}
