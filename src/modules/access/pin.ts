import { verifyPassword } from "better-auth/crypto";
import { db } from "@/lib/db";
import { clearAttempts, registerAttempt } from "./login-limit";
import type { Access } from "./permissions";

export const PIN = /^\d{4,8}$/;

export type Approver = Access & { id: string; name: string };

/**
 * Checks a manager's PIN at somebody else's screen. Five wrong tries lock it for 15 minutes (PRD 11).
 * The answer never says whether the person or the PIN was wrong.
 */
export async function checkPin(userId: string, pin: string, ip: string): Promise<Approver | "wrongPin" | "tooManyTries"> {
  const key = `pin:${userId}`;
  if (!(await registerAttempt(db, key, ip)).allowed) return "tooManyTries";
  const user = await db.user.findUnique({
    where: { id: userId, active: true, deletedAt: null },
    include: { role: { include: { permissions: true } } },
  });
  if (!user?.pinHash || !PIN.test(pin) || !(await verifyPassword({ hash: user.pinHash, password: pin }))) return "wrongPin";
  await clearAttempts(db, key, ip);
  return { id: user.id, name: user.name, isAdmin: user.role.isAdmin, permissions: new Set(user.role.permissions.map((p) => p.permission)) };
}
