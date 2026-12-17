import type { Prisma } from "@/generated/prisma/client";
import { formatMoney } from "@/lib/money";
import type { Tx } from "@/lib/db";
import { NOT_PROMISED } from "@/modules/inventory/stock";
import type { Candidate, TrashHandler } from "@/modules/system/trash";
import { dues } from "./ledger";
import { toPoisha } from "@/lib/poisha";
import { syncPayment, syncPurchase, syncReturn } from "./sync";

const contains = (q: string) => ({ contains: q, mode: "insensitive" as const });
const only = (ids?: string[]) => (ids ? { id: { in: ids } } : {});
const live = { deletedAt: null };
const inTrash = { deletedAt: { not: null } };
const old = (before: Date) => ({ deletedAt: { lte: before } });

export const supplierWhere = (q: string): Prisma.SupplierWhereInput => ({
  ...live,
  ...(q && { OR: [{ name: contains(q) }, { contact: contains(q) }, { phone: contains(q) }] }),
});

export const purchaseWhere = (q: string): Prisma.PurchaseWhereInput => ({
  ...live,
  ...(q && {
    OR: [
      { number: contains(q) },
      { reference: contains(q) },
      { supplier: { name: contains(q) } },
      { lines: { some: { OR: [{ articleName: contains(q) }, { articleNumber: contains(q) }] } } },
    ],
  }),
});

export const supplierTrash: TrashHandler = {
  async candidates(tx, actor, q, ids) {
    const rows = await tx.supplier.findMany({ where: { AND: [supplierWhere(q), only(ids)] }, orderBy: { name: "asc" } });
    const due = await dues(tx, rows.map((r) => r.id));
    return rows.map((r) => {
      const amount = due.get(r.id) ?? 0;
      // The Admin may delete a supplier with a due. It is written off (PRD 6.17).
      return { id: r.id, label: r.name, reason: amount && !actor.isAdmin ? "hasDue" : null, effects: { writtenOff: amount } };
    });
  },
  async trashed(tx) {
    const rows = await tx.supplier.findMany({ where: inTrash });
    return rows.map((r) => ({ id: r.id, label: r.name, batchId: r.deleteBatchId!, blocked: null }));
  },
  mark: (tx, where, data) => tx.supplier.updateMany({ where, data }),
  // Purchases still name their supplier, so a used one waits in Trash.
  purge: (tx, before) =>
    tx.supplier.deleteMany({ where: { ...old(before), purchases: { none: {} }, payments: { none: {} }, returns: { none: {} } } }),
};

/** Only the Admin can delete or restore purchases, payments and returns. Others correct them with a return (PRD 6.17). */
const adminOnly = (actor: { isAdmin: boolean }) => (actor.isAdmin ? null : ("adminOnly" as const));

const ids = (rows: { id: string }[]) => rows.map((r) => r.id);

async function pairsHere(tx: Tx, variantIds: string[]) {
  const rows = await tx.stockBalance.groupBy({
    by: ["variantId"],
    where: { variantId: { in: variantIds }, status: { in: NOT_PROMISED } },
    _sum: { pairs: true },
  });
  return new Map(rows.map((r) => [r.variantId, r._sum.pairs ?? 0]));
}

export const purchaseTrash: TrashHandler = {
  async candidates(tx, actor, q, only_) {
    const rows = await tx.purchase.findMany({
      where: { AND: [purchaseWhere(q), only(only_)] },
      include: {
        supplier: true,
        lines: { include: { receiptLines: { where: { receipt: { undoneAt: null } } } } },
        payments: { where: live },
        returns: { where: live, include: { lines: { include: { purchaseLine: true } } } },
      },
      orderBy: { number: "asc" },
    });
    const here = await pairsHere(tx, rows.flatMap((r) => r.lines.flatMap((l) => l.variantId ?? [])));
    const refs = rows.flatMap((r) => [r.id, ...ids(r.payments), ...ids(r.returns)]);
    const booked = new Map(
      (await tx.supplierEntry.groupBy({ by: ["refId"], where: { refId: { in: refs } }, _sum: { amount: true } })).map((e) => [
        e.refId,
        toPoisha(e._sum.amount ?? "0"),
      ]),
    );
    return rows.map((r): Candidate => {
      // Pairs that were sent back have already left.
      const out = new Map<string, number>();
      for (const l of r.lines) {
        if (!l.variantId) continue;
        const back = r.returns.flatMap((x) => x.lines.filter((y) => y.purchaseLineId === l.id));
        const sum = (list: { pairs: number }[]) => list.reduce((total, x) => total + x.pairs, 0);
        out.set(l.variantId, sum(l.receiptLines) - sum(back));
      }
      const stockOut = [...out.values()].reduce((sum, pairs) => sum + pairs, 0);
      const gone = [...out].some(([id, pairs]) => pairs > (here.get(id) ?? 0));
      const reason = adminOnly(actor) ?? (gone ? "pairsGone" : null);
      // The next purchase in this list can only use what is left.
      if (!reason) for (const [id, pairs] of out) here.set(id, (here.get(id) ?? 0) - pairs);
      const due = [r.id, ...ids(r.payments), ...ids(r.returns)].reduce((sum, id) => sum + (booked.get(id) ?? 0), 0);
      return {
        id: r.id,
        label: `${r.number} (${r.supplier.name})`,
        reason,
        effects: { stockOut, ...(due > 0 ? { dueDown: due } : { dueUp: -due }) },
        linked: [
          ...r.payments.map((p) => ({ label: r.number, payment: { amount: p.amount.toString(), method: p.method } })),
          ...r.returns.map((x) => ({ label: x.number })),
        ],
      };
    });
  },
  async trashed(tx, actor) {
    if (!actor.isAdmin) return [];
    const rows = await tx.purchase.findMany({ where: inTrash, include: { supplier: true } });
    return rows.map((r) => ({
      id: r.id,
      label: `${r.number} (${r.supplier.name})`,
      batchId: r.deleteBatchId!,
      blocked: r.supplier.deletedAt ? "supplierInTrash" : null,
    }));
  },
  async mark(tx, where, data, actor) {
    const purchases = ids(await tx.purchase.findMany({ where, select: { id: true } }));
    const along = { purchaseId: { in: purchases }, ...(data.deletedAt ? live : { deleteBatchId: where.deleteBatchId }) };
    const payments = ids(await tx.supplierPayment.findMany({ where: along, select: { id: true } }));
    const returns = ids(await tx.supplierReturn.findMany({ where: along, select: { id: true } }));
    await tx.purchase.updateMany({ where: { id: { in: purchases } }, data });
    await tx.supplierPayment.updateMany({ where: { id: { in: payments } }, data });
    await tx.supplierReturn.updateMany({ where: { id: { in: returns } }, data });
    // Deleting: returned pairs come back, then the delivery leaves. Restoring goes the other way round.
    if (data.deletedAt) for (const id of returns) await syncReturn(tx, actor, id);
    for (const id of purchases) await syncPurchase(tx, actor, id);
    if (!data.deletedAt) for (const id of returns) await syncReturn(tx, actor, id);
    for (const id of payments) await syncPayment(tx, actor, id);
  },
  async purge(tx, before) {
    const photos = await tx.purchase.findMany({ where: { ...old(before), billPhoto: { not: null } }, select: { billPhoto: true } });
    const { count } = await tx.purchase.deleteMany({ where: old(before) });
    return { count, files: photos.map((p) => p.billPhoto!) };
  },
};

/** Went to Trash together with its purchase, so it is restored with it and not listed on its own. */
const withPurchase = (r: { deleteBatchId: string | null; purchase: { deleteBatchId: string | null } | null }) =>
  Boolean(r.purchase?.deleteBatchId && r.purchase.deleteBatchId === r.deleteBatchId);
const blocked = (r: { supplier: { deletedAt: Date | null }; purchase: { deletedAt: Date | null } | null }) =>
  r.purchase?.deletedAt ? ("purchaseInTrash" as const) : r.supplier.deletedAt ? ("supplierInTrash" as const) : null;

export const supplierReturnTrash: TrashHandler = {
  async candidates(tx, actor, q, only_) {
    const rows = await tx.supplierReturn.findMany({
      where: { ...live, ...only(only_), ...(q && { number: contains(q) }) },
      include: { supplier: true, lines: true },
      orderBy: { number: "asc" },
    });
    return rows.map((r) => ({
      id: r.id,
      label: `${r.number} (${r.supplier.name})`,
      reason: adminOnly(actor),
      effects: { stockIn: r.lines.reduce((sum, l) => sum + l.pairs, 0), dueUp: toPoisha(r.amount) },
    }));
  },
  async trashed(tx, actor) {
    if (!actor.isAdmin) return [];
    const rows = await tx.supplierReturn.findMany({ where: inTrash, include: { supplier: true, purchase: true } });
    return rows
      .filter((r) => !withPurchase(r))
      .map((r) => ({ id: r.id, label: `${r.number} (${r.supplier.name})`, batchId: r.deleteBatchId!, blocked: blocked(r) }));
  },
  async mark(tx, where, data, actor) {
    const rows = ids(await tx.supplierReturn.findMany({ where, select: { id: true } }));
    await tx.supplierReturn.updateMany({ where: { id: { in: rows } }, data });
    for (const id of rows) await syncReturn(tx, actor, id);
  },
  purge: (tx, before) => tx.supplierReturn.deleteMany({ where: old(before) }),
};

const paymentLabel = (p: { amount: Prisma.Decimal; supplier: { name: string } }) => `${p.supplier.name}: ${formatMoney(p.amount, "en")}`;

export const supplierPaymentTrash: TrashHandler = {
  async candidates(tx, actor, q, only_) {
    const rows = await tx.supplierPayment.findMany({
      where: { ...live, ...only(only_), ...(q && { supplier: { name: contains(q) } }) },
      include: { supplier: true },
      orderBy: { createdAt: "asc" },
    });
    return rows.map((r) => ({ id: r.id, label: paymentLabel(r), reason: adminOnly(actor), effects: { dueUp: toPoisha(r.amount) } }));
  },
  async trashed(tx, actor) {
    if (!actor.isAdmin) return [];
    const rows = await tx.supplierPayment.findMany({ where: inTrash, include: { supplier: true, purchase: true } });
    return rows
      .filter((r) => !withPurchase(r))
      .map((r) => ({ id: r.id, label: paymentLabel(r), batchId: r.deleteBatchId!, blocked: blocked(r) }));
  },
  async mark(tx, where, data, actor) {
    const rows = ids(await tx.supplierPayment.findMany({ where, select: { id: true } }));
    await tx.supplierPayment.updateMany({ where: { id: { in: rows } }, data });
    for (const id of rows) await syncPayment(tx, actor, id);
  },
  purge: (tx, before) => tx.supplierPayment.deleteMany({ where: old(before) }),
};
