import type { TrashEntity } from "@/modules/system/trash-rules";

/** The managed lists (PRD CAT-05, CAT-06). The key is the address: /lists/brands */
export const LISTS = {
  categories: "category",
  brands: "brand",
  colours: "colour",
  sizes: "sizeChart",
  cartons: "sizeRun",
  materials: "material",
  soles: "sole",
  occasions: "occasion",
  seasons: "season",
} as const satisfies Record<string, TrashEntity>;

export type ListSlug = keyof typeof LISTS;
export type ListEntity = (typeof LISTS)[ListSlug];

export const ATTRIBUTE_KINDS = ["material", "sole", "occasion", "season"] as const;
export type AttributeKind = (typeof ATTRIBUTE_KINDS)[number];

export const isAttribute = (entity: string): entity is AttributeKind =>
  (ATTRIBUTE_KINDS as readonly string[]).includes(entity);

export const GENDERS = ["men", "women", "boys", "girls", "kids", "unisex"] as const;
export type Gender = (typeof GENDERS)[number];

/** The letter in PG-M-1042. */
export const GENDER_LETTER: Record<Gender, string> = { men: "M", women: "W", boys: "B", girls: "G", kids: "K", unisex: "U" };

/** The ready size chart that fits each group. */
export const GENDER_CHART: Record<Gender, string> = {
  men: "Men",
  women: "Women",
  boys: "Boys and girls",
  girls: "Boys and girls",
  kids: "Kids",
  unisex: "Men",
};
