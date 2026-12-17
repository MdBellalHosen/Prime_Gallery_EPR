import type { Prisma } from "@/generated/prisma/client";
import type { TrashHandler } from "@/modules/system/trash";
import { covers } from "./permissions";

const contains = (q: string) => ({ contains: q, mode: "insensitive" as const });

export function userWhere(q: string): Prisma.UserWhereInput {
  return {
    deletedAt: null,
    ...(q && { OR: [{ name: contains(q) }, { email: contains(q) }, { phone: contains(q) }] }),
  };
}

export function roleWhere(q: string): Prisma.RoleWhereInput {
  return { deletedAt: null, ...(q && { OR: [{ nameEn: contains(q) }, { nameBn: contains(q) }] }) };
}

const withPermissions = { role: { include: { permissions: true } } } as const;
const access = (r: { isAdmin: boolean; permissions: { permission: string }[] }) => ({
  isAdmin: r.isAdmin,
  permissions: r.permissions.map((p) => p.permission),
});

export const userTrash: TrashHandler = {
  async candidates(tx, actor, q, ids) {
    const users = await tx.user.findMany({
      where: { AND: [userWhere(q), ids ? { id: { in: ids } } : {}] },
      include: withPermissions,
      orderBy: { name: "asc" },
    });
    // Skipping yourself also protects the last Admin: only an Admin can delete an Admin.
    return users.map((u) => ({
      id: u.id,
      label: u.name,
      reason: u.id === actor.id ? "self" : covers(actor, access(u.role)) ? null : "higherRole",
    }));
  },
  async trashed(tx, actor) {
    const users = await tx.user.findMany({ where: { deletedAt: { not: null } }, include: withPermissions });
    return users.map((u) => ({
      id: u.id,
      label: u.name,
      batchId: u.deleteBatchId!,
      blocked: !covers(actor, access(u.role)) ? "higherRole" : u.role.deletedAt ? "roleInTrash" : null,
    }));
  },
  async mark(tx, where, data) {
    await tx.user.updateMany({ where, data });
    if (data.deletedAt) await tx.session.deleteMany({ where: { userId: where.id } });
  },
  purge: (tx, before) => tx.user.deleteMany({ where: { deletedAt: { lte: before } } }),
};

export const roleTrash: TrashHandler = {
  async candidates(tx, actor, q, ids) {
    const roles = await tx.role.findMany({
      where: { AND: [roleWhere(q), ids ? { id: { in: ids } } : {}] },
      include: { permissions: true, _count: { select: { users: { where: { deletedAt: null } } } } },
      orderBy: { nameEn: "asc" },
    });
    return roles.map((r) => ({
      id: r.id,
      label: r.nameEn,
      reason: r.isAdmin ? "adminRole" : r._count.users ? "roleInUse" : covers(actor, access(r)) ? null : "higherRole",
    }));
  },
  async trashed(tx, actor) {
    const roles = await tx.role.findMany({ where: { deletedAt: { not: null } }, include: { permissions: true } });
    return roles.map((r) => ({
      id: r.id,
      label: r.nameEn,
      batchId: r.deleteBatchId!,
      blocked: covers(actor, access(r)) ? null : "higherRole",
    }));
  },
  mark: (tx, where, data) => tx.role.updateMany({ where, data }),
  purge: (tx, before) =>
    tx.role.deleteMany({ where: { deletedAt: { lte: before }, isAdmin: false, users: { none: {} } } }),
};
