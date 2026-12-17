import type { Prisma } from "@/generated/prisma/client";
import type { Tx } from "@/lib/db";
import { can, covers, type Access } from "@/modules/access/permissions";
import { MANAGE, TRASH_ENTITIES, type Plan, type Row, type Scope, type SkipReason, type TrashEntity } from "./trash-rules";

export type TrashActor = Access & { id: string; name: string };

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

/** Decides what a delete would do. It changes nothing. */
export async function planDelete(tx: Tx, actor: TrashActor, entity: TrashEntity, scope: Scope): Promise<Plan> {
  const pick = "ids" in scope ? { id: { in: scope.ids } } : {};
  const q = "ids" in scope ? "" : scope.q;
  const plan: Plan = { remove: [], skipped: [] };
  const add = (row: Row, reason: SkipReason | null) =>
    reason ? plan.skipped.push({ ...row, reason }) : plan.remove.push(row);

  if (entity === "user") {
    const users = await tx.user.findMany({
      where: { AND: [userWhere(q), pick] },
      include: withPermissions,
      orderBy: { name: "asc" },
    });
    // Skipping yourself also protects the last Admin: only an Admin can delete an Admin.
    for (const u of users)
      add(
        { id: u.id, label: u.name },
        u.id === actor.id ? "self" : covers(actor, access(u.role)) ? null : "higherRole",
      );
  } else {
    const roles = await tx.role.findMany({
      where: { AND: [roleWhere(q), pick] },
      include: { permissions: true, _count: { select: { users: { where: { deletedAt: null } } } } },
      orderBy: { nameEn: "asc" },
    });
    for (const r of roles)
      add(
        { id: r.id, label: r.nameEn },
        r.isAdmin ? "adminRole" : r._count.users ? "roleInUse" : covers(actor, access(r)) ? null : "higherRole",
      );
  }
  return plan;
}

export async function moveToTrash(tx: Tx, actor: TrashActor, entity: TrashEntity, rows: Row[]) {
  const batch = await tx.deleteBatch.create({
    data: { entity, count: rows.length, actorId: actor.id, actorName: actor.name },
  });
  const where = { id: { in: rows.map((r) => r.id) }, deletedAt: null };
  const data = { deletedAt: new Date(), deleteBatchId: batch.id };
  if (entity === "user") {
    await tx.user.updateMany({ where, data });
    await tx.session.deleteMany({ where: { userId: where.id } });
  } else {
    await tx.role.updateMany({ where, data });
  }
  return batch;
}

export type TrashRow = Row & { entity: TrashEntity; blocked: SkipReason | null };
export type TrashBatch = { id: string; entity: TrashEntity; at: Date; actorId: string; actorName: string; rows: TrashRow[] };

/** What is in Trash, limited to what this user may restore. Newest first. */
export async function listTrash(tx: Tx, actor: TrashActor, only?: { batchId?: string; rowId?: string }) {
  const entities = TRASH_ENTITIES.filter((e) => can(actor, MANAGE[e]));
  const inTrash = { deletedAt: { not: null }, ...(only?.rowId && { id: only.rowId }) };
  const batches = await tx.deleteBatch.findMany({
    where: {
      entity: { in: entities },
      ...(only?.batchId && { id: only.batchId }),
      OR: [{ users: { some: inTrash } }, { roles: { some: inTrash } }],
    },
    include: {
      users: { where: inTrash, include: withPermissions, orderBy: { name: "asc" } },
      roles: { where: inTrash, include: { permissions: true }, orderBy: { nameEn: "asc" } },
    },
    orderBy: { createdAt: "desc" },
  });
  return batches.map((b): TrashBatch => {
    const entity = b.entity as TrashEntity;
    const rows: TrashRow[] =
      entity === "user"
        ? b.users.map((u) => ({
            id: u.id,
            entity,
            label: u.name,
            blocked: !covers(actor, access(u.role)) ? "higherRole" : u.role.deletedAt ? "roleInTrash" : null,
          }))
        : b.roles.map((r) => ({
            id: r.id,
            entity,
            label: r.nameEn,
            blocked: covers(actor, access(r)) ? null : "higherRole",
          }));
    return { id: b.id, entity, at: b.createdAt, actorId: b.actorId, actorName: b.actorName, rows };
  });
}

export async function restoreRows(tx: Tx, batch: TrashBatch) {
  const rows = batch.rows.filter((r) => !r.blocked);
  const where = { id: { in: rows.map((r) => r.id) }, deleteBatchId: batch.id };
  const data = { deletedAt: null, deleteBatchId: null };
  if (batch.entity === "user") await tx.user.updateMany({ where, data });
  else await tx.role.updateMany({ where, data });
  const left = await (batch.entity === "user"
    ? tx.user.count({ where: { deleteBatchId: batch.id } })
    : tx.role.count({ where: { deleteBatchId: batch.id } }));
  if (!left) await tx.deleteBatch.update({ where: { id: batch.id }, data: { restoredAt: new Date() } });
  return rows;
}

/** Permanent. Users go first, because a role cannot go while a user still points to it. */
export async function purgeTrash(tx: Tx, before: Date) {
  const where = { deletedAt: { lte: before } };
  const users = await tx.user.deleteMany({ where });
  const roles = await tx.role.deleteMany({ where: { ...where, isAdmin: false, users: { none: {} } } });
  return users.count + roles.count;
}
