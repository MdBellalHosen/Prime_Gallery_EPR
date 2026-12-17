import type { Locale } from "@/i18n/config";

/** The Bangla name on a Bangla screen. If it is missing, the English one (PRD UI-06). */
export function nameOf(item: { nameEn: string; nameBn: string | null }, locale: Locale) {
  return (locale === "bn" && item.nameBn) || item.nameEn;
}
