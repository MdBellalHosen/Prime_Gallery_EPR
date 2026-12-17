/** "Store", 2 racks, 3 shelves → Store-R1-S1 … Store-R2-S3 (PRD 5.4). 0 means that this level is not used. */
export function rackCodes(zone: string, racks: number, shelves: number) {
  const list = (letter: string, count: number) => (count ? Array.from({ length: count }, (_, i) => `-${letter}${i + 1}`) : [""]);
  return list("R", racks).flatMap((r) => list("S", shelves).map((s) => `${zone}${r}${s}`));
}
export const MAX_RACKS = 500;
/** Letters of any language would not scan or sort well, and racks are read aloud in the shop. */
export const RACK_CODE = /^[A-Za-z0-9][A-Za-z0-9 -]{0,28}$/;

export const PAIR_STATUSES = ["available", "display", "reserved", "damaged", "mismatched", "repair", "claim"] as const;
/** What staff can choose. Reserved is set by a held bill or a booking, never by hand. */
export const CHOOSE_STATUS = ["available", "display", "damaged", "mismatched", "repair", "claim"] as const;
