import type { Permission } from "@/modules/access/permissions";

export const TRASH_DAYS = 30;
/** Above this number, or for "Delete all", the user types the confirm word (PRD DEL-04). */
export const TYPE_TO_CONFIRM_ABOVE = 10;
export const CONFIRM_WORD = "DELETE";

export const TRASH_ENTITIES = ["user", "role"] as const;
export type TrashEntity = (typeof TRASH_ENTITIES)[number];

export const MANAGE: Record<TrashEntity, Permission> = { user: "users.manage", role: "roles.manage" };

export type SkipReason = "self" | "higherRole" | "adminRole" | "roleInUse" | "roleInTrash";
export type Scope = { ids: string[] } | { all: true; q: string };
export type Row = { id: string; label: string };
export type Skipped = Row & { reason: SkipReason };
export type Plan = { remove: Row[]; skipped: Skipped[] };
