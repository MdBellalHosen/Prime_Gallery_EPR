import type { Permission } from "@/modules/access/permissions";

export const TRASH_DAYS = 30;
/** Above this number, or for "Delete all", the user types the confirm word (PRD DEL-04). */
export const TYPE_TO_CONFIRM_ABOVE = 10;
export const CONFIRM_WORD = "DELETE";

/** Everything that can go to Trash, with the permission needed to manage it. */
export const MANAGE = {
  user: "users.manage",
  role: "roles.manage",
  article: "products.manage",
  category: "categories.manage",
  brand: "products.manage",
  colour: "products.manage",
  sizeChart: "products.manage",
  material: "products.manage",
  sole: "products.manage",
  occasion: "products.manage",
  season: "products.manage",
} as const satisfies Record<string, Permission>;

export type TrashEntity = keyof typeof MANAGE;
export const TRASH_ENTITIES = Object.keys(MANAGE) as [TrashEntity, ...TrashEntity[]];

export type SkipReason =
  | "self"
  | "higherRole"
  | "adminRole"
  | "roleInUse"
  | "roleInTrash"
  | "hasStock"
  | "inUse"
  | "hasChildren"
  | "parentInTrash";

export type Scope = { ids: string[] } | { all: true; q: string };
export type Row = { id: string; label: string };
export type Skipped = Row & { reason: SkipReason };
/** `pairs` is the stock that leaves the shop with these rows. */
export type Plan = { remove: Row[]; skipped: Skipped[]; pairs: number };
