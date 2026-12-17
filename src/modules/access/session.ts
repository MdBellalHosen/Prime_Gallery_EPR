import "server-only";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { asLocale, asTheme } from "@/i18n/config";
import { db } from "@/lib/db";
import { auth } from "./auth";
import { can, type Access, type Permission } from "./permissions";

export type Actor = Access & {
  id: string;
  sessionId: string;
  name: string;
  email: string;
  locale: ReturnType<typeof asLocale>;
  theme: ReturnType<typeof asTheme>;
  role: { id: string; nameEn: string; nameBn: string | null };
  /** Highest discount in % without asking a manager. */
  maxDiscount: number;
  hasPin: boolean;
};

/** The logged-in user with fresh permissions, or null. Read from the database on every request. */
export const getActor = cache(async (): Promise<Actor | null> => {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return null;
  const user = await db.user.findUnique({
    where: { id: session.user.id, active: true, deletedAt: null },
    include: { role: { include: { permissions: true } } },
  });
  if (!user) return null;
  return {
    id: user.id,
    sessionId: session.session.id,
    name: user.name,
    email: user.email,
    locale: asLocale(user.locale),
    theme: asTheme(user.theme),
    isAdmin: user.role.isAdmin,
    permissions: new Set(user.role.permissions.map((p) => p.permission)),
    maxDiscount: user.role.maxDiscount,
    hasPin: Boolean(user.pinHash),
    role: { id: user.role.id, nameEn: user.role.nameEn, nameBn: user.role.nameBn },
  };
});

/** For pages. Sends visitors to the login page. */
export async function requireActor() {
  return (await getActor()) ?? redirect("/login");
}

/** For server actions: the user, or null when not allowed. */
export async function actorWith(permission: Permission) {
  const actor = await getActor();
  return actor && can(actor, permission) ? actor : null;
}

export async function requestInfo() {
  const h = await headers();
  // Nginx adds the real client address as the last entry. Earlier entries can be faked.
  const ip = h.get("x-forwarded-for")?.split(",").at(-1)?.trim() || "unknown";
  return { ip, userAgent: h.get("user-agent")?.slice(0, 300) ?? null };
}
