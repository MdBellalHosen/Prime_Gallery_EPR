import type { Method } from "@/modules/purchasing/methods";
import type { Tx } from "@/lib/db";
import { toPoisha } from "@/lib/poisha";
import type { VatMode } from "./math";

type Name = { en: string; bn: string | null };
/** What a receipt shows. No cost, so it can go to every cashier. Money in poisha. */
export type ReceiptData = {
  id: string;
  number: string;
  at: string;
  cashier: string;
  salesperson: string | null;
  customer: { name: string; phone: string } | null;
  lines: { name: Name; colour: Name; number: string; size: string; pairs: number; price: number; discount: number; total: number }[];
  pairs: number;
  subtotal: number;
  discount: number;
  vat: number;
  vatMode: VatMode;
  vatRate: string;
  total: number;
  payments: { method: Method; amount: number; reference: string | null }[];
  received: number | null;
  change: number;
  prints: number;
  isVoid: boolean;
  note: string | null;
};

export async function receiptOf(db: Pick<Tx, "sale">, id: string): Promise<ReceiptData> {
  const s = await db.sale.findUniqueOrThrow({
    where: { id },
    include: { lines: { orderBy: { sort: "asc" } }, payments: true, customer: true },
  });
  const cash = s.payments.filter((p) => p.method === "cash").reduce((sum, p) => sum + toPoisha(p.amount), 0);
  const received = s.cashReceived === null ? null : toPoisha(s.cashReceived);
  return {
    id: s.id,
    number: s.number,
    at: s.at.toISOString(),
    cashier: s.cashierName,
    salesperson: s.salespersonName,
    customer: s.customer && !s.customer.deletedAt ? { name: s.customer.name, phone: s.customer.phone } : null,
    lines: s.lines.map((l) => ({
      name: { en: l.nameEn, bn: l.nameBn },
      colour: { en: l.colourEn, bn: l.colourBn },
      number: l.articleNumber,
      size: l.sizeLabel,
      pairs: l.pairs,
      price: toPoisha(l.price),
      discount: toPoisha(l.discount),
      total: toPoisha(l.price) * l.pairs - toPoisha(l.discount),
    })),
    pairs: s.pairs,
    subtotal: toPoisha(s.subtotal),
    discount: toPoisha(s.discount),
    vat: toPoisha(s.vat),
    vatMode: s.vatMode as VatMode,
    vatRate: s.vatRate.toString(),
    total: toPoisha(s.total),
    payments: s.payments.map((p) => ({ method: p.method, amount: toPoisha(p.amount), reference: p.reference })),
    received,
    change: received === null ? 0 : received - cash,
    prints: s.prints,
    isVoid: s.status === "void",
    note: s.note,
  };
}
