import type { Prisma } from "@/generated/prisma/client";
import type { Tx } from "@/lib/db";
import type { TrashEntity } from "./trash-rules";

export type AuditActor = { id: string | null; name: string };

export type AuditEntry = {
  action:
    | "login"
    | "login.blocked"
    | "logout"
    | "create"
    | "import"
    | "receive"
    | "receive.undo"
    | "order.close"
    | "move"
    | "pin.change"
    | "approve"
    | "approve.refused"
    | "void"
    | "shift.open"
    | "shift.close"
    | "cash.in"
    | "cash.out"
    | "update"
    | "password.change"
    | "password.reset"
    | "delete"
    | "restore"
    | "trash.empty";
  entity: TrashEntity | "settings" | "session" | "trash" | "stock" | "sale" | "shift" | "customer";
  entityId?: string;
  label?: string;
  before?: Prisma.InputJsonObject;
  after?: Prisma.InputJsonObject;
};

/** Call inside the same transaction as the change, so one never exists without the other. */
export async function writeAudit(
  tx: Pick<Tx, "auditLog">,
  actor: AuditActor,
  request: { ip: string; userAgent: string | null },
  entry: AuditEntry,
) {
  await tx.auditLog.create({
    data: {
      actorId: actor.id,
      actorName: actor.name,
      ip: request.ip,
      userAgent: request.userAgent,
      ...entry,
    },
  });
}

/** Keeps only the fields that really changed. */
export function changed<T extends Prisma.InputJsonObject>(before: T, after: T) {
  const keys = Object.keys(after).filter((k) => JSON.stringify(before[k]) !== JSON.stringify(after[k]));
  if (!keys.length) return null;
  const pick = (o: T) => Object.fromEntries(keys.map((k) => [k, o[k] ?? null])) as Prisma.InputJsonObject;
  return { before: pick(before), after: pick(after) };
}
