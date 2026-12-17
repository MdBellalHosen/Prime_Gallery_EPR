"use server";

import { hashPassword, verifyPassword } from "better-auth/crypto";
import { refresh } from "next/cache";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { asLocale, asTheme, COOKIE_MAX_AGE, LOCALE_COOKIE, THEME_COOKIE } from "@/i18n/config";
import { db } from "@/lib/db";
import { normalizePhone, toLatinDigits } from "@/lib/format";
import { writeAudit } from "@/modules/system/audit";
import { fail, type Result } from "@/modules/system/result";
import { auth, PASSWORD_MAX, PASSWORD_MIN } from "./auth";
import { clearAttempts, registerAttempt } from "./login-limit";
import { PIN } from "./pin";
import { getActor, requestInfo } from "./session";

async function remember(name: string, value: string) {
  (await cookies()).set(name, value, {
    maxAge: COOKIE_MAX_AGE,
    sameSite: "lax",
    path: "/",
    secure: process.env.BETTER_AUTH_URL?.startsWith("https://"),
  });
}

const loginInput = z.object({ identifier: z.string().trim().min(1).max(200), password: z.string().min(1).max(PASSWORD_MAX) });

export async function login(input: { identifier: string; password: string }): Promise<Result> {
  const parsed = loginInput.safeParse(input);
  if (!parsed.success) return fail("loginFailed");
  const { password } = parsed.data;
  const typed = parsed.data.identifier.toLowerCase();
  const identifier = typed.includes("@") ? typed : (normalizePhone(typed) ?? typed);
  const request = await requestInfo();

  if (!(await registerAttempt(db, identifier, request.ip)).allowed) {
    await writeAudit(db, { id: null, name: identifier }, request, { action: "login.blocked", entity: "session" });
    return fail("tooManyTries");
  }

  const user = await db.user.findFirst({
    where: { OR: [{ email: identifier }, { phone: identifier }], active: true, deletedAt: null },
  });
  try {
    // An unknown user still runs the password check, so the answer takes the same time.
    await auth.api.signInEmail({
      body: { email: user?.email ?? "nobody@invalid.local", password },
      headers: await headers(),
    });
  } catch {
    return fail("loginFailed");
  }
  if (!user) return fail("loginFailed");

  await clearAttempts(db, identifier, request.ip);
  await writeAudit(db, user, request, { action: "login", entity: "session" });
  await remember(LOCALE_COOKIE, asLocale(user.locale));
  await remember(THEME_COOKIE, asTheme(user.theme));
  return { ok: true };
}

export async function logout() {
  const actor = await getActor();
  if (actor) await writeAudit(db, actor, await requestInfo(), { action: "logout", entity: "session" });
  await auth.api.signOut({ headers: await headers() });
  redirect("/login");
}

/** Also works on the login page, where there is no user yet. */
export async function setLocale(value: string) {
  const locale = asLocale(value);
  await remember(LOCALE_COOKIE, locale);
  const actor = await getActor();
  if (actor) await db.user.update({ where: { id: actor.id }, data: { locale } });
}

export async function setTheme(value: string) {
  const theme = asTheme(value);
  await remember(THEME_COOKIE, theme);
  const actor = await getActor();
  if (actor) await db.user.update({ where: { id: actor.id }, data: { theme } });
}

export async function changePassword(input: { current: string; next: string }): Promise<Result> {
  const actor = await getActor();
  if (!actor) return fail("signedOut");
  const next = z.string().min(PASSWORD_MIN).max(PASSWORD_MAX).safeParse(input.next);
  if (!next.success) return fail("checkForm", { next: "passwordLength" });
  const request = await requestInfo();
  const key = `password:${actor.id}`;
  if (!(await registerAttempt(db, key, request.ip)).allowed) return fail("tooManyTries");
  const login = { userId: actor.id, providerId: "credential" };
  const account = await db.account.findFirst({ where: login });
  if (!account?.password || !(await verifyPassword({ hash: account.password, password: String(input.current) })))
    return fail("checkForm", { current: "wrongPassword" });
  await clearAttempts(db, key, request.ip);
  const password = await hashPassword(next.data);
  await db.$transaction(async (tx) => {
    await tx.account.updateMany({ where: login, data: { password } });
    // This computer keeps its login. A new one would send the user away from the page.
    await tx.session.deleteMany({ where: { userId: actor.id, id: { not: actor.sessionId } } });
    await writeAudit(tx, actor, request, {
      action: "password.change",
      entity: "user",
      entityId: actor.id,
      label: actor.name,
    });
  });
  return { ok: true };
}

/** The PIN for approvals at the counter. Needs the password, so a screen left open is not enough to set one. */
export async function setPin(input: { current: string; pin: string }): Promise<Result> {
  const actor = await getActor();
  if (!actor) return fail("signedOut");
  const pin = toLatinDigits(String(input.pin)).trim();
  if (!PIN.test(pin)) return fail("checkForm", { pin: "pinInvalid" });
  const request = await requestInfo();
  const key = `password:${actor.id}`;
  if (!(await registerAttempt(db, key, request.ip)).allowed) return fail("tooManyTries");
  const account = await db.account.findFirst({ where: { userId: actor.id, providerId: "credential" } });
  if (!account?.password || !(await verifyPassword({ hash: account.password, password: String(input.current) })))
    return fail("checkForm", { current: "wrongPassword" });
  await clearAttempts(db, key, request.ip);
  const pinHash = await hashPassword(pin);
  await db.$transaction(async (tx) => {
    await tx.user.update({ where: { id: actor.id }, data: { pinHash } });
    await writeAudit(tx, actor, request, { action: "pin.change", entity: "user", entityId: actor.id, label: actor.name });
  });
  refresh();
  return { ok: true };
}
