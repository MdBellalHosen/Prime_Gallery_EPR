"use server";

import { hashPassword } from "better-auth/crypto";
import { refresh } from "next/cache";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { normalizePhone } from "@/lib/format";
import { changed, writeAudit } from "@/modules/system/audit";
import { fail, type ErrorKey, type Result } from "@/modules/system/result";
import { assertAdminLeft, LastAdminError, lockAdmins } from "./admins";
import { PASSWORD_MAX, PASSWORD_MIN } from "./auth";
import { covers } from "./permissions";
import { actorWith, requestInfo } from "./session";

const input = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.email().max(200).transform((v) => v.toLowerCase()),
  phone: z.string().max(40),
  roleId: z.string().min(1),
  active: z.boolean(),
  password: z.string(),
});

export type StaffInput = z.input<typeof input>;

const FIELD_ERROR: Record<string, ErrorKey> = {
  name: "required",
  email: "emailInvalid",
  phone: "phoneInvalid",
  roleId: "required",
};

/** Creates a staff member, or updates one when `id` is given. An empty password keeps the old one. */
export async function saveStaff(id: string | null, raw: StaffInput): Promise<Result> {
  const actor = await actorWith("users.manage");
  if (!actor) return fail("notAllowed");

  const trimmed = typeof raw?.email === "string" ? { ...raw, email: raw.email.trim() } : raw;
  const parsed = input.safeParse(trimmed);
  const fields: Record<string, ErrorKey> = {};
  for (const issue of parsed.error?.issues ?? []) {
    const key = String(issue.path[0]);
    fields[key] = FIELD_ERROR[key] ?? "required";
  }
  const phone = raw?.phone?.trim() ? normalizePhone(raw.phone) : null;
  if (raw?.phone?.trim() && !phone) fields.phone = "phoneInvalid";
  const password = raw?.password ?? "";
  if ((!id || password) && (password.length < PASSWORD_MIN || password.length > PASSWORD_MAX))
    fields.password = "passwordLength";
  if (!parsed.success || Object.keys(fields).length) return fail("checkForm", fields);

  const { name, email, roleId, active } = parsed.data;
  const request = await requestInfo();
  const hash = password ? await hashPassword(password) : null;

  try {
    const error = await db.$transaction(async (tx): Promise<ReturnType<typeof fail> | null> => {
      await lockAdmins(tx);
      const role = await tx.role.findUnique({ where: { id: roleId, deletedAt: null }, include: { permissions: true } });
      if (!role) return fail("checkForm", { roleId: "required" });
      const powers = (r: typeof role) => ({ isAdmin: r.isAdmin, permissions: r.permissions.map((p) => p.permission) });
      if (!covers(actor, powers(role))) return fail("checkForm", { roleId: "roleTooHigh" });

      const taken = await tx.user.findFirst({
        where: { id: { not: id ?? undefined }, OR: [{ email }, ...(phone ? [{ phone }] : [])] },
      });
      if (taken) {
        const field = taken.email === email ? "email" : "phone";
        return fail("checkForm", { [field]: taken.deletedAt ? "inTrash" : "alreadyUsed" });
      }

      const data = { name, email, phone, roleId, active };
      const after = { name, email, phone, role: role.nameEn, active };
      if (!id) {
        const user = await tx.user.create({ data });
        await tx.account.create({
          data: { userId: user.id, accountId: user.id, providerId: "credential", password: hash },
        });
        await writeAudit(tx, actor, request, { action: "create", entity: "user", entityId: user.id, label: name, after });
        return null;
      }

      const old = await tx.user.findUnique({
        where: { id, deletedAt: null },
        include: { role: { include: { permissions: true } } },
      });
      if (!old) return fail("notFound");
      if (!covers(actor, powers(old.role))) return fail("notAllowed");
      if (id === actor.id && (!active || roleId !== old.roleId)) return fail("ownAccess");

      await tx.user.update({ where: { id }, data });
      await assertAdminLeft(tx);
      const diff = changed({ name: old.name, email: old.email, phone: old.phone, role: old.role.nameEn, active: old.active }, after);
      if (diff) await writeAudit(tx, actor, request, { action: "update", entity: "user", entityId: id, label: name, ...diff });
      if (hash) {
        await tx.account.updateMany({ where: { userId: id, providerId: "credential" }, data: { password: hash } });
        await writeAudit(tx, actor, request, { action: "password.reset", entity: "user", entityId: id, label: name });
      }
      // Log the person out everywhere when access is taken away or the password changes.
      if (id !== actor.id && (!active || hash)) await tx.session.deleteMany({ where: { userId: id } });
      return null;
    });
    if (error) return error;
  } catch (e) {
    if (e instanceof LastAdminError) return fail("lastAdmin");
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")
      return fail("checkForm", { email: "alreadyUsed" });
    throw e;
  }
  refresh();
  return { ok: true };
}
