import type { PairStatus, PaymentMethod } from "@/generated/prisma/client";
import { Prisma } from "@/generated/prisma/client";
import type { Tx } from "@/lib/db";
import { addVariants } from "@/modules/catalog/article";
import { fromPoisha, toPoisha } from "@/lib/poisha";
import { billOf, syncPayment, syncPurchase, syncReturn } from "./sync";

type Who = { id: string; name: string };

export class PurchaseError extends Error {
  constructor(readonly key: "notFound" | "listChanged" | "belowReceived" | "tooManyPairs" | "nothingReceived" | "returnedPairs" | "discountHigh") {
    super(key);
  }
}

export type PurchaseData = {
  supplierId: string;
  reference: string | null;
  date: Date;
  discount: string;
  vat: string;
  transport: string;
  transportInBill: boolean;
  note: string | null;
};
/** One box of the colour × size grid. The size is created on the shoe if it was not there yet. */
export type PurchaseCell = { articleId: string; colourId: string; sizeId: string; pairs: number; unitCost: string };

async function nextNumber(tx: Tx, prefix: "PO" | "SR") {
  const sequence = prefix === "PO" ? "purchase_number_seq" : "supplier_return_number_seq";
  const [{ n }] = await tx.$queryRaw<{ n: bigint }[]>`SELECT nextval(${sequence}::regclass) AS n`;
  return `${prefix}-${n}`;
}

/** Locks the purchase, so two people cannot receive or return the same pairs. */
export async function lockPurchase(tx: Tx, id: string) {
  await tx.$queryRaw`SELECT id FROM purchases WHERE id = ${id} FOR UPDATE`;
  const purchase = await tx.purchase.findUnique({
    where: { id, deletedAt: null },
    include: {
      supplier: true,
      lines: {
        orderBy: { sort: "asc" },
        include: {
          receiptLines: { where: { receipt: { undoneAt: null } } },
          returnLines: { where: { return: { deletedAt: null } } },
        },
      },
    },
  });
  if (!purchase) throw new PurchaseError("notFound");
  const sum = (rows: { pairs: number }[]) => rows.reduce((total, r) => total + r.pairs, 0);
  return {
    ...purchase,
    lines: purchase.lines.map(({ receiptLines, returnLines, ...line }) => ({
      ...line,
      received: sum(receiptLines),
      returned: sum(returnLines),
    })),
  };
}

async function resolve(tx: Tx, cells: PurchaseCell[]) {
  const lines: Prisma.PurchaseLineUncheckedCreateWithoutPurchaseInput[] = [];
  for (const articleId of new Set(cells.map((c) => c.articleId))) {
    const mine = cells.filter((c) => c.articleId === articleId);
    await addVariants(tx, articleId, mine);
    const article = await tx.article.findUnique({
      where: { id: articleId },
      include: { colours: { include: { colour: true, variants: { include: { size: true } } } } },
    });
    for (const cell of mine) {
      const link = article?.colours.find((c) => c.colourId === cell.colourId);
      const variant = link?.variants.find((v) => v.sizeId === cell.sizeId);
      if (!article || !link || !variant) throw new PurchaseError("listChanged");
      lines.push({
        variantId: variant.id,
        articleNumber: article.number,
        articleName: article.nameEn,
        colourName: link.colour.nameEn,
        sizeLabel: variant.size.label,
        sort: lines.length,
        pairs: cell.pairs,
        unitCost: cell.unitCost,
      });
    }
  }
  return lines;
}

export async function savePurchase(tx: Tx, who: Who, id: string | null, data: PurchaseData, cells: PurchaseCell[]) {
  const old = id ? await lockPurchase(tx, id) : null;
  if (!(await tx.supplier.count({ where: { id: data.supplierId, ...(data.supplierId !== old?.supplierId && { deletedAt: null }) } })))
    throw new PurchaseError("listChanged");
  const lines = await resolve(tx, cells);
  const purchaseId =
    id ?? (await tx.purchase.create({ data: { ...data, number: await nextNumber(tx, "PO"), actorName: who.name } })).id;
  if (old) {
    await tx.purchase.update({ where: { id: purchaseId }, data });
    // A line whose shoe is deleted for good cannot be in the form. It stays as it is.
    const going = old.lines.filter((l) => l.variantId && !lines.some((n) => n.variantId === l.variantId));
    if (going.some((l) => l.received)) throw new PurchaseError("belowReceived");
    await tx.purchaseLine.deleteMany({ where: { id: { in: going.map((l) => l.id) } } });
  }
  for (const line of lines) {
    const before = old?.lines.find((l) => l.variantId === line.variantId);
    if (before && line.pairs < before.received) throw new PurchaseError("belowReceived");
    if (before) await tx.purchaseLine.update({ where: { id: before.id }, data: line });
    else await tx.purchaseLine.create({ data: { ...line, purchaseId } });
  }
  const saved = await tx.purchase.findUniqueOrThrow({ where: { id: purchaseId }, include: { lines: true } });
  if (toPoisha(saved.discount) > billOf(saved).subtotal) throw new PurchaseError("discountHigh");
  await syncPurchase(tx, who, purchaseId);
  // Its payments and returns belong to the same supplier, so they move along (PRD ADM-05).
  if (old && old.supplierId !== data.supplierId) {
    const mine = { where: { purchaseId }, data: { supplierId: data.supplierId } };
    await tx.supplierPayment.updateMany(mine);
    await tx.supplierReturn.updateMany(mine);
    for (const { id: x } of await tx.supplierPayment.findMany({ where: { purchaseId } })) await syncPayment(tx, who, x);
    for (const { id: x } of await tx.supplierReturn.findMany({ where: { purchaseId } })) await syncReturn(tx, who, x);
  }
  return { old, purchase: await tx.purchase.findUniqueOrThrow({ where: { id: purchaseId }, include: { supplier: true } }) };
}

export type Arrival = { lineId: string; pairs: number; locationId: string };

export async function receivePurchase(tx: Tx, who: Who, id: string, arrivals: Arrival[]) {
  const purchase = await lockPurchase(tx, id);
  const racks = [...new Set(arrivals.map((a) => a.locationId))];
  if ((await tx.location.count({ where: { id: { in: racks }, deletedAt: null } })) !== racks.length) throw new PurchaseError("listChanged");
  for (const a of arrivals) {
    const line = purchase.lines.find((l) => l.id === a.lineId);
    if (!line?.variantId) throw new PurchaseError("listChanged");
    if (a.pairs > line.pairs - line.received) throw new PurchaseError("tooManyPairs");
  }
  const bill = billOf(purchase);
  const receipt = await tx.receipt.create({
    data: {
      purchaseId: id,
      actorName: who.name,
      lines: {
        create: arrivals.map((a) => ({
          purchaseLineId: a.lineId,
          pairs: a.pairs,
          locationId: a.locationId,
          landedCost: fromPoisha(bill.landed(toPoisha(purchase.lines.find((l) => l.id === a.lineId)!.unitCost))),
        })),
      },
    },
  });
  await syncPurchase(tx, who, id, false);
  return { purchase, receipt, pairs: arrivals.reduce((sum, a) => sum + a.pairs, 0) };
}

export async function undoReceipt(tx: Tx, who: Who, receiptId: string) {
  const found = await tx.receipt.findUnique({ where: { id: receiptId }, include: { lines: true } });
  if (!found) throw new PurchaseError("notFound");
  const purchase = await lockPurchase(tx, found.purchaseId);
  const { count } = await tx.receipt.updateMany({ where: { id: receiptId, undoneAt: null }, data: { undoneAt: new Date(), undoneBy: who.name } });
  if (!count) throw new PurchaseError("notFound");
  // Pairs that went back to the supplier must have arrived in another delivery.
  for (const r of found.lines) {
    const line = purchase.lines.find((l) => l.id === r.purchaseLineId)!;
    if (line.received - r.pairs < line.returned) throw new PurchaseError("returnedPairs");
  }
  await syncPurchase(tx, who, purchase.id);
  return { purchase, pairs: found.lines.reduce((sum, l) => sum + l.pairs, 0) };
}

/** The supplier will not send the rest: the order becomes what has arrived. */
export async function closeRest(tx: Tx, who: Who, id: string) {
  const purchase = await lockPurchase(tx, id);
  if (!purchase.lines.some((l) => l.received)) throw new PurchaseError("nothingReceived");
  for (const line of purchase.lines) {
    if (!line.received) await tx.purchaseLine.delete({ where: { id: line.id } });
    else if (line.received < line.pairs) await tx.purchaseLine.update({ where: { id: line.id }, data: { pairs: line.received } });
  }
  const left = await tx.purchase.findUniqueOrThrow({ where: { id }, include: { lines: true } });
  if (toPoisha(left.discount) > billOf(left).subtotal) throw new PurchaseError("discountHigh");
  await syncPurchase(tx, who, id);
  return { purchase, pairs: purchase.lines.reduce((sum, l) => sum + l.pairs - l.received, 0) };
}

export type ReturnData = {
  date: Date;
  reason: string;
  fromStatus: PairStatus;
  lines: { lineId: string; pairs: number; credit: string }[];
};

export async function createReturn(tx: Tx, who: Who, purchaseId: string, { lines, ...data }: ReturnData) {
  const purchase = await lockPurchase(tx, purchaseId);
  for (const l of lines) {
    const line = purchase.lines.find((x) => x.id === l.lineId);
    if (!line?.variantId) throw new PurchaseError("listChanged");
    if (l.pairs > line.received - line.returned) throw new PurchaseError("tooManyPairs");
  }
  const made = await tx.supplierReturn.create({
    data: {
      ...data,
      number: await nextNumber(tx, "SR"),
      purchaseId,
      supplierId: purchase.supplierId,
      amount: fromPoisha(lines.reduce((sum, l) => sum + l.pairs * toPoisha(l.credit), 0)),
      actorName: who.name,
      lines: { create: lines.map((l) => ({ purchaseLineId: l.lineId, pairs: l.pairs, credit: l.credit })) },
    },
  });
  await syncReturn(tx, who, made.id, false);
  return { purchase, made, pairs: lines.reduce((sum, l) => sum + l.pairs, 0) };
}

export type PaymentData = {
  supplierId: string;
  purchaseId: string | null;
  date: Date;
  amount: string;
  method: PaymentMethod;
  reference: string | null;
  note: string | null;
};

export async function savePayment(tx: Tx, who: Who, id: string | null, data: PaymentData) {
  const old = id ? await tx.supplierPayment.findUnique({ where: { id, deletedAt: null } }) : null;
  if (id && !old) throw new PurchaseError("notFound");
  if (!old && !(await tx.supplier.count({ where: { id: data.supplierId, deletedAt: null } }))) throw new PurchaseError("notFound");
  if (data.purchaseId && !(await tx.purchase.count({ where: { id: data.purchaseId, supplierId: data.supplierId } })))
    throw new PurchaseError("listChanged");
  const payment = old
    ? await tx.supplierPayment.update({ where: { id: old.id }, data })
    : await tx.supplierPayment.create({ data: { ...data, actorName: who.name } });
  await syncPayment(tx, who, payment.id, Boolean(old));
  return { old, payment };
}
