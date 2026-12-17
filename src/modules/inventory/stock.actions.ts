"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { db, type Tx } from "@/lib/db";
import { toLatinDigits } from "@/lib/format";
import { parsePairs } from "@/lib/money";
import { can } from "@/modules/access/permissions";
import { actorWith, getActor, requestInfo, type Actor } from "@/modules/access/session";
import { writeAudit, type AuditEntry } from "@/modules/system/audit";
import { fail, type ErrorKey, type Result } from "@/modules/system/result";
import { CHOOSE_STATUS, MAX_RACKS, PAIR_STATUSES, RACK_CODE, rackCodes } from "./racks";
import { defaultLocation, NotEnoughPairsError, openStock, StockChangedError } from "./stock";

async function run(actor: Actor, work: (tx: Tx) => Promise<AuditEntry | null>): Promise<Result> {
  const request = await requestInfo();
  try {
    await db.$transaction(async (tx) => {
      const entry = await work(tx);
      if (entry) await writeAudit(tx, actor, request, entry);
    }, { timeout: 30_000 });
  } catch (e) {
    if (e instanceof StockChangedError) return fail("listChanged");
    if (e instanceof NotEnoughPairsError) return fail("notEnoughPairs");
    throw e;
  }
  refresh();
  return { ok: true };
}

const rackOf = async (tx: Tx, id: string) => {
  const rack = await tx.location.findUnique({ where: { id, deletedAt: null } });
  if (!rack) throw new StockChangedError();
  return rack;
};
const sizeOf = async (tx: Tx, id: string) => {
  const v = await tx.variant.findFirst({
    where: { id, articleColour: { article: { deletedAt: null } } },
    include: { size: true, articleColour: { include: { colour: true, article: true } } },
  });
  if (!v) throw new StockChangedError();
  const { article, colour } = v.articleColour;
  return { articleId: article.id, label: `${article.nameEn} (${article.number}), ${colour.nameEn} ${v.size.label}` };
};

const id = z.string().min(1).max(40);
const common = { variantId: id, locationId: id, status: z.enum(PAIR_STATUSES), pairs: z.string().max(10), note: z.string().trim().max(300) };
const input = z.discriminatedUnion("what", [
  z.object({ what: z.literal("rack"), ...common, toLocationId: z.string().max(40) }),
  z.object({ what: z.literal("status"), ...common, toStatus: z.enum(CHOOSE_STATUS) }),
  z.object({ what: z.literal("count"), ...common, was: z.number().int() }),
]);
export type StockChange = z.input<typeof input>;

/** Moves pairs to another rack, changes their status, or corrects their number (PRD INV-01 to INV-03). */
export async function changeStock(raw: StockChange): Promise<Result> {
  const parsed = input.safeParse(raw);
  if (!parsed.success) return fail("checkForm");
  const v = parsed.data;
  const actor = await actorWith(v.what === "status" ? "inventory.status" : "inventory.manage");
  // Reserved pairs belong to a customer's bill. They are released there.
  if (!actor || v.status === "reserved") return fail("notAllowed");
  const fields: Record<string, ErrorKey> = {};
  const pairs = parsePairs(v.pairs);
  if (pairs === null || (v.what !== "count" && !pairs) || !v.pairs.trim()) fields.pairs = "pairsInvalid";
  if (v.what !== "rack" && !v.note) fields.note = "required";
  if (v.what === "rack" && (!v.toLocationId || v.toLocationId === v.locationId)) fields.toLocationId = "chooseOther";
  if (v.what === "status" && v.toStatus === v.status) fields.toStatus = "chooseOther";
  if (Object.keys(fields).length) return fail("checkForm", fields);

  return run(actor, async (tx) => {
    const { articleId, label } = await sizeOf(tx, v.variantId);
    const from = await rackOf(tx, v.locationId);
    const book = await openStock(tx, actor, [v.variantId]);
    const here = book.at(v.variantId, v.locationId, v.status);
    const note = v.note || null;
    const entry = { entity: "stock", entityId: articleId, label } as const;
    if (v.what === "count") {
      // Somebody sold or moved a pair since the screen was opened.
      if (here !== v.was) throw new StockChangedError();
      if (pairs === here) return null;
      if (pairs! > here) book.put(v.variantId, from.id, v.status, pairs! - here, { type: "adjust", note });
      else book.takeFrom(v.variantId, from.id, v.status, here - pairs!, { type: "adjust", note });
      await book.save();
      return {
        ...entry,
        action: "update",
        before: { rack: from.code, status: v.status, count: here },
        after: { rack: from.code, status: v.status, count: pairs!, note },
      };
    }
    const to = v.what === "rack" ? await rackOf(tx, v.toLocationId) : from;
    const toStatus = v.what === "status" ? v.toStatus : v.status;
    const why = { type: v.what === "rack" ? ("transfer" as const) : ("status" as const), note };
    book.takeFrom(v.variantId, from.id, v.status, pairs!, why);
    book.put(v.variantId, to.id, toStatus, pairs!, why);
    await book.save();
    return {
      ...entry,
      action: "move",
      before: { rack: from.code, status: v.status },
      after: { rack: to.code, status: toStatus, count: pairs!, note },
    };
  });
}

/** Puts all good pairs of one colour on one rack. */
export async function moveColour(articleColourId: string, toLocationId: string): Promise<Result> {
  const actor = await actorWith("inventory.manage");
  if (!actor) return fail("notAllowed");
  if (!toLocationId) return fail("checkForm", { toLocationId: "required" });
  return run(actor, async (tx) => {
    const to = await rackOf(tx, String(toLocationId));
    const link = await tx.articleColour.findFirst({
      where: { id: String(articleColourId), article: { deletedAt: null } },
      include: { colour: true, article: true, variants: { select: { id: true } } },
    });
    if (!link) throw new StockChangedError();
    const book = await openStock(tx, actor, link.variants.map((v) => v.id));
    let count = 0;
    for (const { id: variantId } of link.variants)
      for (const place of book.placesOf(variantId, "available")) {
        if (place.locationId === to.id) continue;
        book.takeFrom(variantId, place.locationId, "available", place.pairs, { type: "transfer" });
        book.put(variantId, to.id, "available", place.pairs, { type: "transfer" });
        count += place.pairs;
      }
    await book.save();
    if (!count) return null;
    return {
      action: "move",
      entity: "stock",
      entityId: link.articleId,
      label: `${link.article.nameEn} (${link.article.number}), ${link.colour.nameEn}`,
      after: { rack: to.code, count },
    };
  });
}

/** Adds every rack and shelf of a zone at once. Codes that exist already are left alone. */
export async function addRacks(raw: { zone: string; racks: string; shelves: string }): Promise<Result<{ added: number }>> {
  const actor = await actorWith("inventory.manage");
  if (!actor) return fail("notAllowed");
  const zone = toLatinDigits(String(raw.zone)).trim().replace(/\s+/g, " ");
  const fields: Record<string, ErrorKey> = {};
  if (!RACK_CODE.test(zone)) fields.zone = "rackInvalid";
  const count = (name: "racks" | "shelves") => {
    const n = parsePairs(String(raw[name]));
    if (n === null || n > 99) fields[name] = "rackCount";
    return n ?? 0;
  };
  const [racks, shelves] = [count("racks"), count("shelves")];
  if (Object.keys(fields).length) return fail("checkForm", fields);
  const codes = rackCodes(zone, racks, shelves);
  if (codes.length > MAX_RACKS) return fail("checkForm", { racks: "rackCount" });
  const request = await requestInfo();
  const result = await db.$transaction(async (tx): Promise<Result<{ added: number }>> => {
    const { branchId } = await defaultLocation(tx);
    const taken = await tx.location.findMany({ where: { branchId, code: { in: codes, mode: "insensitive" } } });
    const used = new Set(taken.map((l) => l.code.toLowerCase()));
    const fresh = codes.filter((c) => !used.has(c.toLowerCase()));
    if (!fresh.length) return fail("checkForm", { zone: taken.some((l) => l.deletedAt) ? "inTrash" : "alreadyUsed" });
    await tx.location.createMany({ data: fresh.map((code) => ({ branchId, code })) });
    await writeAudit(tx, actor, request, { action: "create", entity: "location", label: zone, after: { count: fresh.length, names: fresh } });
    return { ok: true, added: fresh.length };
  });
  if (result.ok) refresh();
  return result;
}

/** Renames a rack, or makes it the place where new pairs go. */
export async function saveRack(rackId: string, raw: { code: string; isDefault: boolean }): Promise<Result> {
  const actor = await getActor();
  if (!actor || !can(actor, "inventory.manage")) return fail("notAllowed");
  const code = toLatinDigits(String(raw.code)).trim().replace(/\s+/g, " ");
  if (!RACK_CODE.test(code)) return fail("checkForm", { code: "rackInvalid" });
  const request = await requestInfo();
  const result = await db.$transaction(async (tx): Promise<Result> => {
    const old = await tx.location.findUnique({ where: { id: String(rackId), deletedAt: null } });
    if (!old) return fail("notFound");
    const taken = await tx.location.findFirst({
      where: { id: { not: old.id }, branchId: old.branchId, code: { equals: code, mode: "insensitive" } },
    });
    if (taken) return fail("checkForm", { code: taken.deletedAt ? "inTrash" : "alreadyUsed" });
    const isDefault = old.isDefault || raw.isDefault === true;
    if (isDefault && !old.isDefault) await tx.location.updateMany({ where: { branchId: old.branchId, isDefault: true }, data: { isDefault: false } });
    await tx.location.update({ where: { id: old.id }, data: { code, isDefault } });
    if (code !== old.code || isDefault !== old.isDefault)
      await writeAudit(tx, actor, request, {
        action: "update",
        entity: "location",
        entityId: old.id,
        label: code,
        before: { code: old.code, newPairs: old.isDefault },
        after: { code, newPairs: isDefault },
      });
    return { ok: true };
  });
  if (result.ok) refresh();
  return result;
}
