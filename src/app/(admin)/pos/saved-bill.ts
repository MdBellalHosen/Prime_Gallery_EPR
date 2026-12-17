import { uuid } from "@/lib/uuid";
import type { OpenBill } from "./types";

export const emptyBill = (): OpenBill => ({ key: uuid(), lines: [], discount: null, customer: null, salespersonId: null, note: "" });

const place = (actorId: string) => `pos-bill-${actorId}`;

/** The open bill survives a reload or a power cut on this computer. */
export function readBill(actorId: string): OpenBill {
  try {
    const bill = JSON.parse(localStorage.getItem(place(actorId)) ?? "null") as OpenBill | null;
    return bill && typeof bill.key === "string" && Array.isArray(bill.lines) ? bill : emptyBill();
  } catch {
    return emptyBill();
  }
}

export function keepBill(actorId: string, bill: OpenBill) {
  try {
    if (bill.lines.length) localStorage.setItem(place(actorId), JSON.stringify(bill));
    else localStorage.removeItem(place(actorId));
  } catch {
    // Private windows may refuse. The bill still works, only not after a reload.
  }
}
