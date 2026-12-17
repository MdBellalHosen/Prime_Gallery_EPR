"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { db, type Tx } from "@/lib/db";
import { toLatinDigits } from "@/lib/format";
import { parsePairs } from "@/lib/money";
import { actorWith, requestInfo } from "@/modules/access/session";
import { changed, writeAudit } from "@/modules/system/audit";
import { fail, type ErrorKey, type Result } from "@/modules/system/result";
import { MANAGE } from "@/modules/system/trash-rules";
import { isAttribute, LISTS, type ListEntity } from "./list-kinds";

const short = z.string().trim().max(20);
const input = z.object({
  nameEn: z.string().trim().min(1).max(60),
  nameBn: z.string().trim().max(60),
  parentId: z.string().max(40).optional(),
  /** Low-stock level of a category. */
  level: z.string().max(10).optional(),
  /** Carton set: the size chart, and the pairs of each size. */
  chartId: z.string().max(40).optional(),
  carton: z.array(z.object({ sizeId: z.string().max(40), pairs: z.string().max(10) })).max(60).optional(),
  code: z.string().max(10).optional(),
  hex: z.string().max(7).optional(),
  sizes: z
    .array(z.object({ id: z.string().max(40).nullable(), label: short, uk: short, us: short, cm: short }))
    .max(60)
    .optional(),
});

export type ListInput = z.input<typeof input>;
type Input = z.output<typeof input>;
type Saved = { id: string; before?: Prisma.InputJsonObject; after: Prisma.InputJsonObject };

class FieldError extends Error {
  constructor(
    readonly field: string,
    readonly key: ErrorKey,
  ) {
    super(key);
  }
}

const refuse = (taken: { deletedAt: Date | null } | null, field = "nameEn") => {
  if (taken) throw new FieldError(field, taken.deletedAt ? "inTrash" : "alreadyUsed");
};
const missing = () => new FieldError("nameEn", "notFound");
const same = (value: string) => ({ equals: value, mode: "insensitive" as const });
const not = (id: string | null) => ({ not: id ?? undefined });

async function saveBrand(tx: Tx, id: string | null, v: Input): Promise<Saved> {
  refuse(await tx.brand.findFirst({ where: { id: not(id), nameEn: same(v.nameEn) } }));
  const data = { nameEn: v.nameEn, nameBn: v.nameBn || null };
  if (!id) return { id: (await tx.brand.create({ data })).id, after: data };
  const old = await tx.brand.findUnique({ where: { id, deletedAt: null } });
  if (!old) throw missing();
  await tx.brand.update({ where: { id }, data });
  return { id, before: { nameEn: old.nameEn, nameBn: old.nameBn }, after: data };
}

async function saveCategory(tx: Tx, id: string | null, v: Input): Promise<Saved> {
  const parentId = v.parentId || null;
  const parent = parentId ? await tx.category.findUnique({ where: { id: parentId, deletedAt: null } }) : null;
  if (parentId && (!parent || parent.parentId || parentId === id)) throw new FieldError("parentId", "required");
  // Two levels only. A main category with sub-categories cannot move under another one.
  if (id && parentId && (await tx.category.count({ where: { parentId: id } }))) throw new FieldError("parentId", "hasSubCategories");
  refuse(await tx.category.findFirst({ where: { id: not(id), parentId, nameEn: same(v.nameEn) } }));
  const level = toLatinDigits(v.level ?? "").trim();
  if (!/^\d{0,4}$/.test(level)) throw new FieldError("level", "pairsInvalid");
  const data = { nameEn: v.nameEn, nameBn: v.nameBn || null, parentId, reorderLevel: level ? Number(level) : null };
  const after = { nameEn: data.nameEn, nameBn: data.nameBn, parent: parent?.nameEn ?? null, reorderLevel: data.reorderLevel };
  if (!id) {
    const last = await tx.category.aggregate({ where: { parentId }, _max: { sort: true } });
    return { id: (await tx.category.create({ data: { ...data, sort: (last._max.sort ?? -1) + 1 } })).id, after };
  }
  const old = await tx.category.findUnique({ where: { id, deletedAt: null }, include: { parent: true } });
  if (!old) throw missing();
  await tx.category.update({ where: { id }, data });
  return { id, before: { nameEn: old.nameEn, nameBn: old.nameBn, parent: old.parent?.nameEn ?? null, reorderLevel: old.reorderLevel }, after };
}

async function saveColour(tx: Tx, id: string | null, v: Input): Promise<Saved> {
  const code = (v.code ?? "").trim().toUpperCase();
  const hex = (v.hex ?? "").trim().toLowerCase();
  if (!/^[A-Z0-9]{2,5}$/.test(code)) throw new FieldError("code", "codeInvalid");
  if (!/^#[0-9a-f]{6}$/.test(hex)) throw new FieldError("hex", "required");
  refuse(await tx.colour.findFirst({ where: { id: not(id), nameEn: same(v.nameEn) } }));
  refuse(await tx.colour.findFirst({ where: { id: not(id), code } }), "code");
  const data = { nameEn: v.nameEn, nameBn: v.nameBn || null, code, hex };
  if (!id) return { id: (await tx.colour.create({ data })).id, after: data };
  const old = await tx.colour.findUnique({ where: { id, deletedAt: null } });
  if (!old) throw missing();
  await tx.colour.update({ where: { id }, data });
  return { id, before: { nameEn: old.nameEn, nameBn: old.nameBn, code: old.code, hex: old.hex }, after: data };
}

async function saveSizeChart(tx: Tx, id: string | null, v: Input): Promise<Saved> {
  const sizes = (v.sizes ?? [])
    .map((s) => ({
      id: s.id,
      label: toLatinDigits(s.label),
      uk: toLatinDigits(s.uk) || null,
      us: toLatinDigits(s.us) || null,
      cm: toLatinDigits(s.cm) || null,
    }))
    .filter((s) => s.label);
  if (!sizes.length) throw new FieldError("sizes", "required");
  if (new Set(sizes.map((s) => s.label.toLowerCase())).size !== sizes.length) throw new FieldError("sizes", "sizeTwice");
  refuse(await tx.sizeChart.findFirst({ where: { id: not(id), nameEn: same(v.nameEn) } }));
  const data = { nameEn: v.nameEn, nameBn: v.nameBn || null };
  const after = { ...data, sizes: sizes.map((s) => s.label) };
  if (!id) {
    const chart = await tx.sizeChart.create({
      data: { ...data, sizes: { create: sizes.map(({ label, uk, us, cm }, sort) => ({ label, uk, us, cm, sort })) } },
    });
    return { id: chart.id, after };
  }
  const old = await tx.sizeChart.findUnique({
    where: { id, deletedAt: null },
    include: { sizes: { orderBy: { sort: "asc" }, include: { _count: { select: { variants: true } } } } },
  });
  if (!old) throw missing();
  const kept = new Set(sizes.map((s) => s.id).filter(Boolean));
  const going = old.sizes.filter((s) => !kept.has(s.id));
  if (going.some((s) => s._count.variants)) throw new FieldError("sizes", "sizeInUse");
  await tx.size.deleteMany({ where: { id: { in: going.map((s) => s.id) } } });
  await tx.sizeChart.update({ where: { id }, data });
  // Free the old names first, so two sizes can swap.
  const mine = sizes.filter((s) => s.id && old.sizes.some((o) => o.id === s.id));
  for (const s of mine) await tx.size.update({ where: { id: s.id! }, data: { label: `~${s.id}` } });
  for (const [sort, s] of sizes.entries()) {
    const row = { label: s.label, uk: s.uk, us: s.us, cm: s.cm, sort };
    if (mine.includes(s)) await tx.size.update({ where: { id: s.id! }, data: row });
    else await tx.size.create({ data: { ...row, chartId: id } });
  }
  return { id, before: { nameEn: old.nameEn, nameBn: old.nameBn, sizes: old.sizes.map((s) => s.label) }, after };
}

async function saveSizeRun(tx: Tx, id: string | null, v: Input): Promise<Saved> {
  refuse(await tx.sizeRun.findFirst({ where: { id: not(id), nameEn: same(v.nameEn) } }));
  const old = id ? await tx.sizeRun.findUnique({ where: { id, deletedAt: null }, include: { chart: true, lines: { include: { size: true } } } }) : null;
  if (id && !old) throw missing();
  const chart = await tx.sizeChart.findUnique({
    where: { id: v.chartId || "-", ...(v.chartId !== old?.chartId && { deletedAt: null }) },
    include: { sizes: { orderBy: { sort: "asc" } } },
  });
  if (!chart) throw new FieldError("chartId", "required");
  const lines = chart.sizes.flatMap((s) => {
    const pairs = parsePairs(v.carton?.find((c) => c.sizeId === s.id)?.pairs ?? "");
    if (pairs === null || pairs > 999) throw new FieldError("carton", "pairsInvalid");
    return pairs ? [{ sizeId: s.id, pairs, label: s.label }] : [];
  });
  if (!lines.length) throw new FieldError("carton", "cartonEmpty");
  const text = (list: { label: string; pairs: number }[]) => list.map((l) => `${l.label}×${l.pairs}`).join(", ");
  const data = { nameEn: v.nameEn, nameBn: v.nameBn || null, chartId: chart.id };
  const create = lines.map(({ sizeId, pairs }) => ({ sizeId, pairs }));
  const after = { nameEn: data.nameEn, nameBn: data.nameBn, chart: chart.nameEn, carton: text(lines) };
  if (!old) return { id: (await tx.sizeRun.create({ data: { ...data, lines: { create } } })).id, after };
  await tx.sizeRun.update({ where: { id: old.id }, data: { ...data, lines: { deleteMany: {}, create } } });
  const was = old.lines.sort((a, b) => a.size.sort - b.size.sort).map((l) => ({ label: l.size.label, pairs: l.pairs }));
  return { id: old.id, before: { nameEn: old.nameEn, nameBn: old.nameBn, chart: old.chart.nameEn, carton: text(was) }, after };
}

async function saveAttribute(tx: Tx, kind: "material" | "sole" | "occasion" | "season", id: string | null, v: Input): Promise<Saved> {
  refuse(await tx.attribute.findFirst({ where: { id: not(id), kind, nameEn: same(v.nameEn) } }));
  const data = { nameEn: v.nameEn, nameBn: v.nameBn || null };
  if (!id) return { id: (await tx.attribute.create({ data: { ...data, kind } })).id, after: data };
  const old = await tx.attribute.findUnique({ where: { id, kind, deletedAt: null } });
  if (!old) throw missing();
  await tx.attribute.update({ where: { id }, data });
  return { id, before: { nameEn: old.nameEn, nameBn: old.nameBn }, after: data };
}

export async function saveListItem(entity: ListEntity, id: string | null, raw: ListInput): Promise<Result<{ id: string }>> {
  if (!Object.values(LISTS).includes(entity)) return fail("notAllowed");
  const actor = await actorWith(MANAGE[entity]);
  if (!actor) return fail("notAllowed");
  const parsed = input.safeParse(raw);
  if (!parsed.success) return fail("checkForm", { nameEn: "required" });
  const v = parsed.data;
  const request = await requestInfo();
  try {
    const saved = await db.$transaction(async (tx) => {
      const result = isAttribute(entity)
        ? await saveAttribute(tx, entity, id, v)
        : await { brand: saveBrand, category: saveCategory, colour: saveColour, sizeChart: saveSizeChart, sizeRun: saveSizeRun }[entity](tx, id, v);
      const diff = result.before ? changed(result.before, result.after) : { after: result.after };
      if (diff)
        await writeAudit(tx, actor, request, {
          action: id ? "update" : "create",
          entity,
          entityId: result.id,
          label: v.nameEn,
          ...diff,
        });
      return result;
    });
    refresh();
    return { ok: true, id: saved.id };
  } catch (e) {
    if (e instanceof FieldError) return fail("checkForm", { [e.field]: e.key });
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return fail("checkForm", { nameEn: "alreadyUsed" });
    throw e;
  }
}
