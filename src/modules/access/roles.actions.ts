"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { parsePairs } from "@/lib/money";
import { changed, writeAudit } from "@/modules/system/audit";
import { fail, type Result } from "@/modules/system/result";
import { can, covers, isPermission } from "./permissions";
import { actorWith, requestInfo } from "./session";

const input = z.object({
  nameEn: z.string().trim().min(1).max(60),
  nameBn: z.string().trim().max(60),
  maxDiscount: z.string().max(5),
  permissions: z.array(z.string().refine(isPermission)).transform((p) => [...new Set(p)].sort()),
});

export type RoleInput = z.input<typeof input>;

export async function saveRole(id: string | null, raw: RoleInput): Promise<Result<{ id: string }>> {
  const actor = await actorWith("roles.manage");
  if (!actor) return fail("notAllowed");
  const parsed = input.safeParse(raw);
  if (!parsed.success) return fail("checkForm", { nameEn: "required" });
  const { nameEn, permissions } = parsed.data;
  const nameBn = parsed.data.nameBn || null;
  const maxDiscount = parsePairs(parsed.data.maxDiscount);
  if (maxDiscount === null || maxDiscount > 100) return fail("checkForm", { maxDiscount: "percentInvalid" });
  // Nobody can give a role a higher limit than their own.
  if (maxDiscount > 0 && permissions.includes("discount.apply") && !can(actor, "discount.approve") && maxDiscount > actor.maxDiscount)
    return fail("checkForm", { maxDiscount: "roleTooHigh" });
  if (!covers(actor, { isAdmin: false, permissions })) return fail("roleTooHigh");
  const request = await requestInfo();

  try {
    const result = await db.$transaction(async (tx): Promise<Result<{ id: string }>> => {
      const taken = await tx.role.findFirst({
        where: { id: { not: id ?? undefined }, nameEn: { equals: nameEn, mode: "insensitive" } },
      });
      if (taken) return fail("checkForm", { nameEn: taken.deletedAt ? "inTrash" : "alreadyUsed" });
      const after = { nameEn, nameBn, maxDiscount, permissions };
      const rows = permissions.map((permission) => ({ permission }));

      if (!id) {
        const role = await tx.role.create({ data: { nameEn, nameBn, maxDiscount, permissions: { create: rows } } });
        await writeAudit(tx, actor, request, { action: "create", entity: "role", entityId: role.id, label: nameEn, after });
        return { ok: true, id: role.id };
      }

      const old = await tx.role.findUnique({ where: { id, deletedAt: null }, include: { permissions: true } });
      if (!old) return fail("notFound");
      if (old.isAdmin) return fail("adminRole");
      const oldPermissions = old.permissions.map((p) => p.permission).sort();
      if (!covers(actor, { isAdmin: false, permissions: oldPermissions })) return fail("roleTooHigh");
      await tx.role.update({
        where: { id },
        data: { nameEn, nameBn, maxDiscount, permissions: { deleteMany: {}, create: rows } },
      });
      const diff = changed({ nameEn: old.nameEn, nameBn: old.nameBn, maxDiscount: old.maxDiscount, permissions: oldPermissions }, after);
      if (diff) await writeAudit(tx, actor, request, { action: "update", entity: "role", entityId: id, label: nameEn, ...diff });
      return { ok: true, id };
    });
    if (result.ok) refresh();
    return result;
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")
      return fail("checkForm", { nameEn: "alreadyUsed" });
    throw e;
  }
}
