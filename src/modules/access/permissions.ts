/** PRD 6.12: 20 permissions from the reference POS and 11 for Prime Gellery. */
export const PERMISSION_GROUPS = {
  sell: [
    "pos.access",
    "discount.apply",
    "discount.approve",
    "price.override",
    "price.belowMinimum",
    "returns.process",
    "exchange.approveLate",
    "shift.own",
    "shift.all",
    "sales.void",
  ],
  stock: [
    "categories.manage",
    "products.manage",
    "suppliers.manage",
    "inventory.manage",
    "inventory.approveCount",
    "inventory.negative",
    "inventory.status",
    "service.manage",
  ],
  money: [
    "customers.manage",
    "ledgers.manage",
    "expenses.manage",
    "offers.manage",
    "cost.view",
    "reports.view",
    "commission.own",
    "commission.all",
  ],
  system: ["settings.manage", "users.manage", "roles.manage", "audit.view", "bulk.delete"],
} as const;

export type PermissionGroup = keyof typeof PERMISSION_GROUPS;
export type Permission = (typeof PERMISSION_GROUPS)[PermissionGroup][number];

export const ALL_PERMISSIONS = Object.values(PERMISSION_GROUPS).flat() as Permission[];

export function isPermission(value: unknown): value is Permission {
  return ALL_PERMISSIONS.includes(value as Permission);
}

export type Access = { isAdmin: boolean; permissions: ReadonlySet<string> };

export function can(actor: Access, permission: Permission) {
  return actor.isAdmin || actor.permissions.has(permission);
}

/**
 * Nobody may give, change or remove more power than they have themselves.
 * Without this, a manager could create a stronger user and log in as that user.
 */
export function covers(actor: Access, target: { isAdmin: boolean; permissions: Iterable<string> }) {
  if (actor.isAdmin) return true;
  if (target.isAdmin) return false;
  return [...target.permissions].every((p) => actor.permissions.has(p));
}

type DefaultRole = { nameEn: string; nameBn: string; isAdmin?: boolean; permissions: Permission[] };

const REPORTS: Permission[] = ["reports.view", "cost.view"];

/** PRD section 3. The Admin can change all of these except Admin itself. */
export const DEFAULT_ROLES: DefaultRole[] = [
  { nameEn: "Admin", nameBn: "অ্যাডমিন", isAdmin: true, permissions: [] },
  {
    nameEn: "Manager",
    nameBn: "ম্যানেজার",
    permissions: ALL_PERMISSIONS.filter((p) => p !== "settings.manage" && p !== "roles.manage"),
  },
  {
    nameEn: "Cashier",
    nameBn: "ক্যাশিয়ার",
    permissions: ["pos.access", "discount.apply", "returns.process", "shift.own", "customers.manage"],
  },
  { nameEn: "Salesperson", nameBn: "সেলসম্যান", permissions: ["pos.access", "commission.own"] },
  {
    nameEn: "Stock keeper",
    nameBn: "স্টক কিপার",
    permissions: ["products.manage", "categories.manage", "inventory.manage", "inventory.status"],
  },
  {
    nameEn: "Accountant",
    nameBn: "হিসাবরক্ষক",
    permissions: [...REPORTS, "ledgers.manage", "expenses.manage"],
  },
  { nameEn: "Auditor", nameBn: "অডিটর", permissions: [...REPORTS, "audit.view"] },
];
