import { toLatinDigits } from "@/lib/format";

export type Filters = {
  category: string;
  brand: string;
  gender: string;
  size: string;
  colour: string;
  /** Sale price in taka, or "" */
  min: string;
  max: string;
};
export const NO_FILTERS: Filters = { category: "", brand: "", gender: "", size: "", colour: "", min: "", max: "" };

/** `1042 42` is article 1042 in size 42, and `42` alone is every shoe that has a 42 (PRD POS-02). */
export function readQuery(q: string) {
  const text = toLatinDigits(q).trim();
  const m = /^(?:(.+)\s)?(\d{2}(?:\.5)?)$/.exec(text);
  return { text, rest: m ? (m[1]?.trim() ?? "") : text, size: m ? m[2] : null };
}
