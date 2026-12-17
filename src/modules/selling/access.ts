import type { Prisma } from "@/generated/prisma/client";
import { can, type Access } from "@/modules/access/permissions";

/** Who may do what at the counter. Used by the screens and again by the server actions. */
export const usesPos = (a: Access) => can(a, "pos.access");
/** A salesperson builds the bill and holds it. Somebody with a cash drawer takes the money (PRD section 3). */
export const takesMoney = (a: Access) => usesPos(a) && (can(a, "shift.own") || can(a, "shift.all"));
export const usesDrawer = (a: Access) => can(a, "shift.own") || can(a, "shift.all");
export const seesAllSales = (a: Access) => can(a, "shift.all") || can(a, "reports.view") || can(a, "sales.void");
export const seesSales = (a: Access) => takesMoney(a) || seesAllSales(a);
export const addsCustomers = (a: Access) => can(a, "customers.manage");

/** A cashier finds own bills, and any other bill only by its full number, as on the receipt. */
export function ownSales(a: Access & { id: string }, number?: string): Prisma.SaleWhereInput {
  return seesAllSales(a) ? {} : { OR: [{ cashierId: a.id }, ...(number ? [{ number }] : [])] };
}
