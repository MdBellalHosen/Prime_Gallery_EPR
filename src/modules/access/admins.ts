import type { Tx } from "@/lib/db";

export class LastAdminError extends Error {}

/** Makes changes to Admin users wait for each other, so two Admins cannot remove each other at once. */
export async function lockAdmins(tx: Tx) {
  await tx.$queryRaw`SELECT id FROM roles WHERE is_admin FOR UPDATE`;
}

/** Call after the change. Throwing rolls the transaction back. */
export async function assertAdminLeft(tx: Tx) {
  const admins = await tx.user.count({
    where: { active: true, deletedAt: null, role: { isAdmin: true } },
  });
  if (!admins) throw new LastAdminError();
}
