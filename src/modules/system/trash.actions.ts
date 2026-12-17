"use server";

import { verifyPassword } from "better-auth/crypto";
import { refresh } from "next/cache";
import { z } from "zod";
import { db, type Tx } from "@/lib/db";
import { assertAdminLeft, LastAdminError, lockAdmins } from "@/modules/access/admins";
import { clearAttempts, registerAttempt } from "@/modules/access/login-limit";
import { can } from "@/modules/access/permissions";
import { getActor, requestInfo, type Actor } from "@/modules/access/session";
import { NotEnoughPairsError } from "@/modules/inventory/stock";
import { removePhotoFiles } from "@/modules/catalog/photo-files";
import { writeAudit } from "./audit";
import { fail, type Result } from "./result";
import { listTrash, moveToTrash, planDelete, purgeTrash, restoreRows } from "./trash";
import {
  CONFIRM_WORD,
  MANAGE,
  TRASH_ENTITIES,
  TYPE_TO_CONFIRM_ABOVE,
  type Plan,
  type Scope,
  type TrashEntity,
} from "./trash-rules";

const entityInput = z.enum(TRASH_ENTITIES);
const scopeInput = z.union([
  z.object({ ids: z.array(z.string()).min(1).max(1000) }),
  z.object({ all: z.literal(true), q: z.string().max(200) }),
]);

async function authorize(rawEntity: string, rawScope: Scope) {
  const entity = entityInput.safeParse(rawEntity);
  const scope = scopeInput.safeParse(rawScope);
  const actor = await getActor();
  if (!actor || !entity.success || !scope.success || !can(actor, MANAGE[entity.data])) return null;
  const single = "ids" in scope.data && scope.data.ids.length === 1;
  if (!single && !can(actor, "bulk.delete")) return null;
  return { actor, entity: entity.data, scope: scope.data };
}

/** Deleting many purchases also books their stock and dues. */
const LONG = { timeout: 60_000 };

const needsWord = (scope: Scope, plan: Plan) => "all" in scope || plan.remove.length > TYPE_TO_CONFIRM_ABOVE;

/** Step 1: shows what would happen. Nothing is deleted yet (PRD DEL-03). */
export async function previewDelete(entity: TrashEntity, scope: Scope): Promise<Result<{ plan: Plan; typeWord: boolean }>> {
  const request = await authorize(entity, scope);
  if (!request) return fail("notAllowed");
  const plan = await db.$transaction((tx) => planDelete(tx, request.actor, request.entity, request.scope));
  return { ok: true, plan, typeWord: needsWord(request.scope, plan) };
}

/** Step 2: moves the rows to Trash. `expected` is the number the user saw in step 1. */
export async function confirmDelete(
  rawEntity: TrashEntity,
  rawScope: Scope,
  expected: number,
  word: string,
): Promise<Result<{ batchId: string; count: number }>> {
  const allowed = await authorize(rawEntity, rawScope);
  if (!allowed) return fail("notAllowed");
  const { actor, entity, scope } = allowed;
  const request = await requestInfo();
  try {
    const result = await db.$transaction(async (tx): Promise<Result<{ batchId: string; count: number }>> => {
      await lockAdmins(tx);
      const plan = await planDelete(tx, actor, entity, scope);
      if (plan.remove.length !== expected) return fail("listChanged");
      if (!plan.remove.length) return fail("nothingToDelete");
      if (needsWord(scope, plan) && word.trim().toUpperCase() !== CONFIRM_WORD) return fail("typeWord");
      const batch = await moveToTrash(tx, actor, entity, plan.remove);
      await assertAdminLeft(tx);
      await writeAudit(tx, actor, request, {
        action: "delete",
        entity,
        entityId: plan.remove.length === 1 ? plan.remove[0].id : undefined,
        label: plan.remove.length === 1 ? plan.remove[0].label : undefined,
        after: { count: plan.remove.length, ...(plan.effects.stockOut && { pairs: plan.effects.stockOut }), names: plan.remove.map((r) => r.label) },
      });
      return { ok: true, batchId: batch.id, count: plan.remove.length };
    }, LONG);
    if (result.ok) refresh();
    return result;
  } catch (e) {
    if (e instanceof LastAdminError) return fail("lastAdmin");
    if (e instanceof NotEnoughPairsError) return fail("pairsGone");
    throw e;
  }
}

async function restore(actor: Actor, only: { batchId: string; rowId?: string }): Promise<Result<{ count: number }>> {
  const request = await requestInfo();
  const work = async (tx: Tx): Promise<Result<{ count: number }>> => {
    const [batch] = await listTrash(tx, actor, only);
    if (!batch) return fail("notFound");
    // Without the Trash permission you can still undo your own delete.
    if (batch.actorId !== actor.id && !can(actor, "bulk.delete")) return fail("notAllowed");
    const rows = await restoreRows(tx, actor, batch);
    if (!rows.length) return fail("cannotRestore");
    await writeAudit(tx, actor, request, {
      action: "restore",
      entity: batch.entity,
      entityId: rows.length === 1 ? rows[0].id : undefined,
      label: rows.length === 1 ? rows[0].label : undefined,
      after: { count: rows.length, names: rows.map((r) => r.label) },
    });
    return { ok: true, count: rows.length };
  };
  try {
    const result = await db.$transaction(work, LONG);
    if (result.ok) refresh();
    return result;
  } catch (e) {
    if (e instanceof NotEnoughPairsError) return fail("pairsGone");
    throw e;
  }
}

/** Restores one row, or everything that was deleted together. */
export async function restoreTrash(batchId: string, rowId?: string) {
  const actor = await getActor();
  if (!actor) return fail("signedOut");
  return restore(actor, { batchId: String(batchId), rowId: rowId === undefined ? undefined : String(rowId) });
}

/** Permanent. Admin only, with password (PRD DEL-06). */
export async function emptyTrash(password: string): Promise<Result<{ count: number }>> {
  const actor = await getActor();
  if (!actor?.isAdmin) return fail("notAllowed");
  const request = await requestInfo();
  const key = `password:${actor.id}`;
  if (!(await registerAttempt(db, key, request.ip)).allowed) return fail("tooManyTries");
  const account = await db.account.findFirst({ where: { userId: actor.id, providerId: "credential" } });
  if (!account?.password || !(await verifyPassword({ hash: account.password, password: String(password) })))
    return fail("wrongPassword");
  await clearAttempts(db, key, request.ip);
  const { count, files } = await db.$transaction(async (tx) => {
    const gone = await purgeTrash(tx, new Date());
    await writeAudit(tx, actor, request, { action: "trash.empty", entity: "trash", after: { count: gone.count } });
    return gone;
  });
  await removePhotoFiles(files);
  refresh();
  return { ok: true, count };
}
