import type { Locale } from "@/i18n/config";

export const TIME_ZONE = "Asia/Dhaka";

const BANGLA_DIGITS = "০১২৩৪৫৬৭৮৯";

// en-IN and bn-BD both group as 1,24,000, the way amounts are written in Bangladesh.
const INTL: Record<Locale, string> = { en: "en-IN", bn: "bn-BD" };

/** Number boxes accept both ৪২ and 42 (PRD UI-05). */
export function toLatinDigits(value: string) {
  return value.replace(/[০-৯]/g, (d) => String(BANGLA_DIGITS.indexOf(d)));
}

export function toBanglaDigits(value: string) {
  return value.replace(/\d/g, (d) => BANGLA_DIGITS[Number(d)]);
}

export function formatNumber(value: number, locale: Locale) {
  return new Intl.NumberFormat(INTL[locale]).format(value);
}

export function formatDate(date: Date, locale: Locale) {
  const parts = new Intl.DateTimeFormat(INTL[locale], {
    day: "numeric",
    month: locale === "bn" ? "long" : "short",
    year: "numeric",
    timeZone: TIME_ZONE,
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("day")} ${get("month")} ${get("year")}`;
}

/** Bangla says the part of the day instead of AM or PM: দুপুর ১:১৬ */
const BANGLA_DAY_PARTS: [number, string][] = [
  [20, "রাত"],
  [18, "সন্ধ্যা"],
  [15, "বিকাল"],
  [12, "দুপুর"],
  [6, "সকাল"],
  [4, "ভোর"],
  [0, "রাত"],
];

export function formatTime(date: Date, locale: Locale) {
  const options = { hour: "numeric", minute: "2-digit", timeZone: TIME_ZONE } as const;
  if (locale === "en") return new Intl.DateTimeFormat(INTL.en, { ...options, hour12: true }).format(date);
  const parts = new Intl.DateTimeFormat("en-GB", { ...options, hourCycle: "h23" }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  const hour = Number(get("hour"));
  const part = BANGLA_DAY_PARTS.find(([from]) => hour >= from)![1];
  return `${part} ${toBanglaDigits(`${hour % 12 || 12}:${get("minute")}`)}`;
}

export function formatDateTime(date: Date, locale: Locale) {
  return `${formatDate(date, locale)}, ${formatTime(date, locale)}`;
}

/** 2026-12-17 in Dhaka, for date boxes. */
export function dayOf(date: Date) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE }).format(date);
}

/** A date box sends 2026-12-17. Returns null when it is not a real day, or after tomorrow. */
export function parseDay(value: string) {
  if (!/^20\d\d-\d\d-\d\d$/.test(value)) return null;
  const day = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(day.getTime()) && day.toISOString().startsWith(value) && day.getTime() < Date.now() + 2 * 86_400_000 ? day : null;
}

/** Accepts +880 1712-345678, ০১৭১২৩৪৫৬৭৮ and similar. Returns 01712345678, or null. */
export function normalizePhone(value: string) {
  const digits = toLatinDigits(value)
    .replace(/[\s()-]/g, "")
    .replace(/^\+?880/, "0")
    .replace(/^00/, "0");
  return /^01[3-9]\d{8}$/.test(digits) ? digits : null;
}
