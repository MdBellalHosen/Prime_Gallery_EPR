"use server";

import { refresh } from "next/cache";
import { db } from "@/lib/db";
import { parseMoney } from "@/lib/money";
import { toPoisha } from "@/lib/poisha";
import { can } from "@/modules/access/permissions";
import { getActor, requestInfo } from "@/modules/access/session";
import { usesDrawer } from "@/modules/selling/access";
import { writeAudit } from "@/modules/system/audit";
import { fail, type Result } from "@/modules/system/result";
import { NOTES } from "./notes";
import { closeShift, lockOpenShift, openShift, ShiftError } from "./shift";

const explain = (e: unknown) => {
  if (e instanceof ShiftError) return fail(e.key);
  throw e;
};
const clean = (value: string) => String(value).trim().slice(0, 300);

export async function openDrawer(raw: { openingCash: string; note: string }): Promise<Result> {
  const actor = await getActor();
  if (!actor || !usesDrawer(actor)) return fail("notAllowed");
  const cash = parseMoney(String(raw.openingCash).trim() || "0");
  if (cash === null) return fail("checkForm", { openingCash: "moneyInvalid" });
  const request = await requestInfo();
  try {
    await db.$transaction(async (tx) => {
      const shift = await openShift(tx, actor, cash, clean(raw.note) || null);
      await writeAudit(tx, actor, request, { action: "shift.open", entity: "shift", entityId: shift.id, after: { openingCash: cash } });
    });
  } catch (e) {
    return explain(e);
  }
  refresh();
  return { ok: true };
}

export async function moveCash(direction: "in" | "out", raw: { amount: string; reason: string }): Promise<Result> {
  const actor = await getActor();
  if (!actor || !usesDrawer(actor) || (direction !== "in" && direction !== "out")) return fail("notAllowed");
  const amount = parseMoney(String(raw.amount));
  const reason = clean(raw.reason);
  const fields = {
    ...(!amount || !toPoisha(amount) ? { amount: "moneyInvalid" as const } : {}),
    ...(reason ? {} : { reason: "required" as const }),
  };
  if (Object.keys(fields).length) return fail("checkForm", fields);
  const request = await requestInfo();
  try {
    await db.$transaction(async (tx) => {
      const shift = await lockOpenShift(tx);
      if (shift.openedById !== actor.id && !can(actor, "shift.all")) throw new ShiftError("notAllowed");
      await tx.cashMovement.create({ data: { shiftId: shift.id, direction, amount: amount!, reason, actorName: actor.name } });
      await writeAudit(tx, actor, request, {
        action: direction === "in" ? "cash.in" : "cash.out",
        entity: "shift",
        entityId: shift.id,
        after: { cash: amount!, reason },
      });
    });
  } catch (e) {
    return explain(e);
  }
  refresh();
  return { ok: true };
}

/** `notes` is how many of each note were counted. */
export async function countDrawer(notes: Record<string, number>): Promise<Result<{ shiftId: string }>> {
  const actor = await getActor();
  if (!actor || !usesDrawer(actor)) return fail("notAllowed");
  const counted: Record<string, number> = {};
  for (const note of NOTES) {
    const count = notes[note] ?? 0;
    if (!Number.isInteger(count) || count < 0 || count > 99_999) return fail("pairsInvalid");
    if (count) counted[note] = count;
  }
  const request = await requestInfo();
  try {
    const shift = await db.$transaction(async (tx) => {
      const closed = await closeShift(tx, { id: actor.id, name: actor.name, all: can(actor, "shift.all") }, counted);
      await writeAudit(tx, actor, request, {
        action: "shift.close",
        entity: "shift",
        entityId: closed.id,
        after: { countedCash: closed.countedCash!.toString(), expectedCash: closed.expectedCash!.toString() },
      });
      return closed;
    });
    refresh();
    return { ok: true, shiftId: shift.id };
  } catch (e) {
    return explain(e);
  }
}

/** Why the drawer had more or less than expected. It can be written once. */
export async function explainDifference(shiftId: string, note: string): Promise<Result> {
  const actor = await getActor();
  if (!actor || !usesDrawer(actor)) return fail("notAllowed");
  const reason = clean(note);
  if (!reason) return fail("checkForm", { note: "required" });
  const request = await requestInfo();
  const done = await db.$transaction(async (tx) => {
    const { count } = await tx.shift.updateMany({
      where: { id: String(shiftId), closedAt: { not: null }, differenceNote: null, ...(!can(actor, "shift.all") && { openedById: actor.id }) },
      data: { differenceNote: reason },
    });
    if (count) await writeAudit(tx, actor, request, { action: "update", entity: "shift", entityId: String(shiftId), after: { reason } });
    return count;
  });
  if (!done) return fail("notFound");
  refresh();
  return { ok: true };
}
