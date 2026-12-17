"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { toLatinDigits } from "@/lib/format";
import { parseMoney } from "@/lib/money";
import { can } from "@/modules/access/permissions";
import { actorWith, requestInfo, type Actor } from "@/modules/access/session";
import { StockChangedError } from "@/modules/inventory/stock";
import { changed, writeAudit } from "@/modules/system/audit";
import { fail, type ErrorKey, type Result } from "@/modules/system/result";
import { ArticleError, auditArticle, createArticle, updateArticle, type ArticleData } from "./article";
import { GENDERS } from "./list-kinds";
import { removePhotoFiles } from "./photo-files";

const id = z.string().max(40);
const input = z.object({
  number: z.string().max(40),
  nameEn: z.string().trim().max(120),
  nameBn: z.string().trim().max(120),
  gender: z.enum(GENDERS),
  brandId: id,
  categoryId: id,
  sizeChartId: id,
  materialId: id,
  soleId: id,
  occasionId: id,
  seasonId: id,
  heelHeight: z.string().max(10),
  purchasePrice: z.string().max(20).optional(),
  mrp: z.string().max(20),
  salePrice: z.string().max(20),
  minPrice: z.string().max(20),
  note: z.string().trim().max(1000),
  active: z.boolean(),
  cells: z
    .array(
      z.object({
        colourId: id.min(1),
        sizeId: id.min(1),
        was: z.number().int(),
        now: z.number().int().min(0).max(99999),
      }),
    )
    .max(2000)
    .nullable(),
});

export type ArticleInput = z.input<typeof input>;

type Checked = { data: ArticleData; cells: z.output<typeof input>["cells"] };

async function check(actor: Actor, raw: ArticleInput, isNew: boolean): Promise<Checked | ReturnType<typeof fail>> {
  const parsed = input.safeParse(raw);
  if (!parsed.success) {
    const fields: Record<string, ErrorKey> = {};
    for (const issue of parsed.error.issues) fields[String(issue.path[0])] = "required";
    return fail("checkForm", fields);
  }
  const v = parsed.data;
  // Collect every mistake, so the user corrects the form once.
  const fields: Record<string, ErrorKey> = {};
  if (!v.nameEn) fields.nameEn = "required";
  if (!v.sizeChartId) fields.sizeChartId = "required";

  const money = (name: "purchasePrice" | "mrp" | "salePrice" | "minPrice") => {
    const text = v[name]?.trim();
    if (!text) return null;
    const value = parseMoney(text);
    if (value === null) fields[name] = "moneyInvalid";
    return value;
  };
  const salePrice = money("salePrice");
  const mrp = money("mrp");
  const minPrice = money("minPrice");
  // Without cost access the box is not on the screen, and a value sent anyway is ignored.
  const purchasePrice = can(actor, "cost.view") ? money("purchasePrice") : undefined;
  const D = Prisma.Decimal;
  if (!fields.salePrice && (!salePrice || new D(salePrice).isZero())) fields.salePrice = "required";
  if (salePrice && minPrice && new D(minPrice).gt(salePrice)) fields.minPrice = "minPriceHigh";
  if (salePrice && mrp && new D(mrp).lt(salePrice)) fields.mrp = "mrpLow";

  const number = toLatinDigits(v.number).trim().toUpperCase() || null;
  if (number && !/^[A-Z0-9][A-Z0-9-]{0,28}[A-Z0-9]$/.test(number)) fields.number = "numberInvalid";
  const heel = toLatinDigits(v.heelHeight).trim() || null;
  if (heel && !/^\d{1,2}(\.\d)?$/.test(heel)) fields.heelHeight = "heelInvalid";

  if (v.cells ? !v.cells.length : isNew) fields.cells = "chooseColourSize";
  if (v.cells?.length) {
    const colourIds = [...new Set(v.cells.map((c) => c.colourId))];
    const sizeIds = [...new Set(v.cells.map((c) => c.sizeId))];
    const [colours, sizes] = await Promise.all([
      db.colour.count({ where: { id: { in: colourIds } } }),
      db.size.count({ where: { id: { in: sizeIds }, chartId: v.sizeChartId } }),
    ]);
    const boxes = new Set(v.cells.map((c) => `${c.colourId}|${c.sizeId}`));
    if (colours !== colourIds.length || sizes !== sizeIds.length || boxes.size !== colourIds.length * sizeIds.length)
      fields.cells = "listChanged";
  }
  if (Object.keys(fields).length) return fail("checkForm", fields);

  return {
    cells: v.cells,
    data: {
      number,
      nameEn: v.nameEn,
      nameBn: v.nameBn || null,
      gender: v.gender,
      brandId: v.brandId || null,
      categoryId: v.categoryId || null,
      sizeChartId: v.sizeChartId,
      materialId: v.materialId || null,
      soleId: v.soleId || null,
      occasionId: v.occasionId || null,
      seasonId: v.seasonId || null,
      heelHeight: heel,
      ...(purchasePrice !== undefined && { purchasePrice }),
      mrp,
      salePrice: salePrice!,
      minPrice,
      note: v.note || null,
      active: v.active,
    },
  };
}

function explain(e: unknown) {
  if (e instanceof StockChangedError) return fail("listChanged");
  if (e instanceof ArticleError) return e.field ? fail("checkForm", { [e.field]: e.key }) : fail(e.key);
  if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return fail("checkForm", { number: "alreadyUsed" });
  // A brand, category or size was removed for good while the form was open.
  if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2003") return fail("listChanged");
  throw e;
}

export async function saveArticle(articleId: string | null, raw: ArticleInput): Promise<Result<{ id: string }>> {
  const actor = await actorWith("products.manage");
  if (!actor) return fail("notAllowed");
  const checked = await check(actor, raw, !articleId);
  if ("ok" in checked) return checked;
  const { data, cells } = checked;
  const pairsChange = cells?.some((c) => c.was !== c.now);
  if (pairsChange && !can(actor, "inventory.manage")) return fail("notAllowed");
  const request = await requestInfo();

  try {
    const result = await db.$transaction(
      async (tx) => {
        if (!articleId) {
          const article = await createArticle(tx, actor, data, cells!);
          await writeAudit(tx, actor, request, {
            action: "create",
            entity: "article",
            entityId: article.id,
            label: `${article.nameEn} (${article.number})`,
            after: { ...auditArticle(article), pairs: cells!.reduce((sum, c) => sum + c.now, 0) },
          });
          return { id: article.id, files: [] as string[] };
        }
        const { old, article, stockChanges, removedFiles } = await updateArticle(tx, actor, articleId, data, cells);
        const diff = changed(auditArticle(old), auditArticle(article));
        const pairs = stockChanges
          ? {
              before: { pairs: old.colours.flatMap((c) => c.variants.flatMap((v) => v.balances)).reduce((s, b) => s + b.pairs, 0) },
              after: { pairs: cells!.reduce((sum, c) => sum + c.now, 0) },
            }
          : null;
        if (diff || pairs)
          await writeAudit(tx, actor, request, {
            action: "update",
            entity: "article",
            entityId: articleId,
            label: `${article.nameEn} (${article.number})`,
            before: { ...diff?.before, ...pairs?.before },
            after: { ...diff?.after, ...pairs?.after },
          });
        return { id: articleId, files: removedFiles };
      },
      { timeout: 30_000 },
    );
    await removePhotoFiles(result.files);
    refresh();
    return { ok: true, id: result.id };
  } catch (e) {
    return explain(e);
  }
}

const variantInput = z
  .array(
    z.object({
      id: z.string(),
      sku: z.string().max(60),
      barcode: z.string().max(40),
      salePrice: z.string().max(20),
      reorderLevel: z.string().max(6),
    }),
  )
  .max(2000);

export type VariantInput = z.input<typeof variantInput>;

/** SKU, barcode, own price and low-stock level of each size. Field errors use `${id}.sku` and so on. */
export async function saveVariants(articleId: string, raw: VariantInput): Promise<Result> {
  const actor = await actorWith("products.manage");
  if (!actor) return fail("notAllowed");
  const parsed = variantInput.safeParse(raw);
  if (!parsed.success) return fail("checkForm");
  const fields: Record<string, ErrorKey> = {};
  const rows = parsed.data.map((v) => {
    const sku = v.sku.trim().toUpperCase();
    const barcode = toLatinDigits(v.barcode).trim();
    const level = toLatinDigits(v.reorderLevel).trim();
    const price = v.salePrice.trim() ? parseMoney(v.salePrice) : null;
    if (!/^[A-Z0-9][A-Z0-9.-]*$/.test(sku)) fields[`${v.id}.sku`] = "skuInvalid";
    // Printable ASCII is what a Code 128 label can hold.
    if (!/^[\x21-\x7e]{4,40}$/.test(barcode)) fields[`${v.id}.barcode`] = "barcodeInvalid";
    if (v.salePrice.trim() && price === null) fields[`${v.id}.salePrice`] = "moneyInvalid";
    if (!/^\d{0,4}$/.test(level)) fields[`${v.id}.reorderLevel`] = "required";
    return { id: v.id, sku, barcode, salePrice: price, reorderLevel: level ? Number(level) : null };
  });
  for (const name of ["sku", "barcode"] as const) {
    const seen = new Set<string>();
    for (const r of rows) {
      if (seen.has(r[name])) fields[`${r.id}.${name}`] = "alreadyUsed";
      seen.add(r[name]);
    }
  }
  if (Object.keys(fields).length) return fail("checkForm", fields);
  const request = await requestInfo();

  const error = await db.$transaction(
    async (tx) => {
      await tx.$queryRaw`SELECT id FROM articles WHERE id = ${articleId} FOR UPDATE`;
      const article = await tx.article.findUnique({ where: { id: articleId, deletedAt: null } });
      const own = await tx.variant.findMany({ where: { articleColour: { articleId } } });
      if (!article || rows.some((r) => !own.some((v) => v.id === r.id))) return fail("listChanged");
      const taken = await tx.variant.findMany({
        where: {
          id: { notIn: rows.map((r) => r.id) },
          OR: [{ sku: { in: rows.map((r) => r.sku) } }, { barcode: { in: rows.map((r) => r.barcode) } }],
        },
      });
      for (const t of taken)
        for (const r of rows) {
          if (r.sku === t.sku) fields[`${r.id}.sku`] = "alreadyUsed";
          if (r.barcode === t.barcode) fields[`${r.id}.barcode`] = "alreadyUsed";
        }
      if (taken.length) return fail("checkForm", fields);

      const before: Record<string, string> = {};
      const after: Record<string, string> = {};
      const show = (v: { sku: string; barcode: string; salePrice: { toString(): string } | null; reorderLevel: number | null }) =>
        [v.sku, v.barcode, v.salePrice?.toString() ?? "", v.reorderLevel ?? ""].join(" | ");
      const edits = rows.flatMap((r) => {
        const old = own.find((v) => v.id === r.id)!;
        const next = { ...r, salePrice: r.salePrice === null ? null : new Prisma.Decimal(r.salePrice) };
        if (show(old) === show(next)) return [];
        before[old.sku] = show(old);
        after[old.sku] = show(next);
        return [next];
      });
      // First move them out of the way, so two sizes can swap barcodes.
      for (const e of edits)
        await tx.variant.update({ where: { id: e.id }, data: { sku: `~${e.id}`, barcode: `~${e.id}` } });
      for (const { id: variantId, ...data } of edits) await tx.variant.update({ where: { id: variantId }, data });
      if (edits.length)
        await writeAudit(tx, actor, request, {
          action: "update",
          entity: "article",
          entityId: articleId,
          label: `${article.nameEn} (${article.number})`,
          before,
          after,
        });
      return null;
    },
    { timeout: 30_000 },
  );
  if (error) return error;
  refresh();
  return { ok: true };
}
