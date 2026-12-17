import type { Permission } from "@/modules/access/permissions";
import type { Method } from "@/modules/purchasing/methods";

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
  sizeRun: "products.manage",
  location: "inventory.manage",
  supplier: "suppliers.manage",
  purchase: "suppliers.manage",
  supplierReturn: "suppliers.manage",
  supplierPayment: "ledgers.manage",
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
  | "parentInTrash"
  | "rackHasPairs"
  | "defaultRack"
  | "hasDue"
  | "adminOnly"
  | "pairsGone"
  | "supplierInTrash"
  | "purchaseInTrash";

/** What else changes, shown before the delete (PRD ADM-04). Pairs, or money in poisha. */
export type Effects = { stockOut?: number; stockIn?: number; dueDown?: number; dueUp?: number; writtenOff?: number };

export type Scope = { ids: string[] } | { all: true; q: string };
export type Row = { id: string; label: string };
export type Skipped = Row & { reason: SkipReason };
/** A payment shows its amount and method in the user's language. */
export type Linked = { label: string; payment?: { amount: string; method: Method } };
/** `linked` are records that go along, for example the payments of a purchase (PRD ADM-05). */
export type Plan = { remove: Row[]; skipped: Skipped[]; linked: Linked[]; effects: Effects };
