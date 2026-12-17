import { can, type Access } from "@/modules/access/permissions";

/** Who may do what with suppliers and purchases. Used by the screens and again by the server actions. */
export const seesSuppliers = (a: Access) => can(a, "suppliers.manage") || can(a, "ledgers.manage");
export const seesPurchases = (a: Access) => can(a, "suppliers.manage") || can(a, "inventory.manage");
/** A purchase is typed with its prices, so it needs cost access too. */
export const buys = (a: Access) => can(a, "suppliers.manage") && can(a, "cost.view");
export const receives = (a: Access) => can(a, "inventory.manage");
export const sendsBack = (a: Access) => buys(a) && can(a, "inventory.manage");
export const pays = (a: Access) => can(a, "ledgers.manage");
/** After the first delivery only the Admin can change a purchase. Others correct it with a return (PRD 6.17). */
export const editsPurchase = (a: Access, p: { receivedPairs: number }) => buys(a) && (a.isAdmin || !p.receivedPairs);
/** The due is money, but the person who pays must see it. */
export const seesDue = (a: Access) => can(a, "cost.view") || can(a, "ledgers.manage");
