import type { Prisma } from "@/generated/prisma/client";
import type { TrashHandler } from "@/modules/system/trash";

export const locationWhere = (q: string): Prisma.LocationWhereInput => ({
  deletedAt: null,
  ...(q && { code: { contains: q, mode: "insensitive" } }),
});

export const locationTrash: TrashHandler = {
  async candidates(tx, _actor, q, ids) {
    const rows = await tx.location.findMany({
      where: { AND: [locationWhere(q), ids ? { id: { in: ids } } : {}] },
      include: { balances: { where: { pairs: { not: 0 } }, take: 1 } },
      orderBy: { code: "asc" },
    });
    return rows.map((r) => ({
      id: r.id,
      label: r.code,
      reason: r.isDefault ? "defaultRack" : r.balances.length ? "rackHasPairs" : null,
    }));
  },
  async trashed(tx) {
    const rows = await tx.location.findMany({ where: { deletedAt: { not: null } } });
    return rows.map((r) => ({ id: r.id, label: r.code, batchId: r.deleteBatchId!, blocked: null }));
  },
  mark: (tx, where, data) => tx.location.updateMany({ where, data }),
  // Old movements and deliveries still name their rack, so a used one waits in Trash.
  purge: (tx, before) =>
    tx.location.deleteMany({
      where: { deletedAt: { lte: before }, movements: { none: {} }, receiptLines: { none: {} }, balances: { none: {} } },
    }),
};
