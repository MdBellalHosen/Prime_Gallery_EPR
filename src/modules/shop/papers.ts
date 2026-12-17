/** Receipt paper: the roll of a counter printer in mm, or a sheet. */
export const PAPERS = ["80", "58", "A5", "A4"] as const;
export type Paper = (typeof PAPERS)[number];
