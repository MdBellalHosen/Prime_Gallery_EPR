"use server";

import Papa from "papaparse";
import { readSheet as readExcel } from "read-excel-file/node";
import { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { can } from "@/modules/access/permissions";
import { actorWith, requestInfo, type Actor } from "@/modules/access/session";
import { writeAudit } from "@/modules/system/audit";
import { fail, type Result } from "@/modules/system/result";
import { ArticleError, createArticle, type Cell } from "./article";
import { readHeader, readSheet, type ColumnKey, type Lookups, type SheetError } from "./import-sheet";

const MAX_BYTES = 5 * 1024 * 1024;
const MAX_ROWS = 5000;
const SHOWN_ERRORS = 200;

async function readFile(form: FormData) {
  const file = form.get("file");
  if (!(file instanceof File) || !file.size) return fail("fileInvalid");
  if (file.size > MAX_BYTES) return fail("fileTooBig");
  const bytes = Buffer.from(await file.arrayBuffer());
  try {
    // Every .xlsx file is a zip and starts with PK.
    const rows: unknown[][] =
      bytes.subarray(0, 2).toString() === "PK"
        ? await readExcel(bytes)
        : Papa.parse<string[]>(bytes.toString("utf8").replace(/^\uFEFF/, ""), { skipEmptyLines: true }).data;
    if (rows.length > MAX_ROWS + 1) return fail("fileTooBig");
    return { rows };
  } catch {
    return fail("fileInvalid");
  }
}

async function lookups(rows: unknown[][]): Promise<Lookups> {
  const live = { where: { deletedAt: null } };
  const { index } = readHeader(rows[0] ?? []);
  const values = (key: ColumnKey) =>
    index.has(key) ? [...new Set(rows.slice(1).map((r) => String(r[index.get(key)!] ?? "").trim()).filter(Boolean))] : [];
  const [categories, brands, colours, charts, attributes, numbers, variants] = await Promise.all([
    db.category.findMany({ ...live, include: { parent: true } }),
    db.brand.findMany(live),
    db.colour.findMany(live),
    db.sizeChart.findMany({ ...live, include: { sizes: true } }),
    db.attribute.findMany(live),
    db.article.findMany({ select: { number: true, deletedAt: true } }),
    db.variant.findMany({
      where: { OR: [{ sku: { in: values("sku").map((s) => s.toUpperCase()) } }, { barcode: { in: values("barcode") } }] },
      select: { sku: true, barcode: true },
    }),
  ]);
  return {
    categories,
    brands,
    colours,
    charts,
    attributes,
    numbers: new Map(numbers.map((a) => [a.number, Boolean(a.deletedAt)])),
    skus: new Set(variants.map((v) => v.sku)),
    barcodes: new Set(variants.map((v) => v.barcode)),
  };
}

async function parse(actor: Actor, form: FormData) {
  const file = await readFile(form);
  if ("ok" in file) return file;
  const { missing } = readHeader(file.rows[0] ?? []);
  if (missing.length) return { missing };
  const result = readSheet(file.rows, await lookups(file.rows));
  if (!can(actor, "cost.view")) {
    for (const a of result.articles) a.purchasePrice = null;
    result.errors = result.errors.filter((e) => e.column !== "purchasePrice");
  }
  return result;
}

export type ImportPreview = {
  missing: ColumnKey[];
  errors: SheetError[];
  errorCount: number;
  shoes: number;
  sizes: number;
  pairs: number;
  newBrands: string[];
};

async function importer() {
  const actor = await actorWith("products.manage");
  // An import brings opening stock, so it needs the stock permission too.
  return actor && can(actor, "inventory.manage") ? actor : null;
}

const summary = (result: ReturnType<typeof readSheet>): ImportPreview => {
  const variants = result.articles.flatMap((a) => a.variants);
  const names = result.articles.flatMap((a) => (a.brand && "name" in a.brand ? [a.brand.name] : []));
  return {
    missing: [],
    errors: result.errors.slice(0, SHOWN_ERRORS),
    errorCount: result.errors.length,
    shoes: result.articles.length,
    sizes: variants.length,
    pairs: variants.reduce((sum, v) => sum + v.pairs, 0),
    newBrands: [...new Map(names.map((n) => [n.toLowerCase(), n])).values()],
  };
};

/** Step 1: checks the file and lists every mistake. Nothing is saved. */
export async function previewImport(form: FormData): Promise<Result<{ preview: ImportPreview }>> {
  const actor = await importer();
  if (!actor) return fail("notAllowed");
  const result = await parse(actor, form);
  if ("ok" in result) return result;
  if ("missing" in result)
    return {
      ok: true,
      preview: { missing: result.missing, errors: [], errorCount: 0, shoes: 0, sizes: 0, pairs: 0, newBrands: [] },
    };
  return { ok: true, preview: summary(result) };
}

/** Step 2: reads the file again and saves everything, or nothing. */
export async function runImport(form: FormData): Promise<Result<{ shoes: number }>> {
  const actor = await importer();
  if (!actor) return fail("notAllowed");
  const result = await parse(actor, form);
  if ("ok" in result) return result;
  if ("missing" in result || result.errors.length || !result.articles.length) return fail("listChanged");
  const request = await requestInfo();

  try {
    await db.$transaction(
      async (tx) => {
        const brands = new Map<string, string>();
        const brandId = async (brand: (typeof result.articles)[number]["brand"]) => {
          if (!brand) return null;
          if ("id" in brand) return brand.id;
          const key = brand.name.toLowerCase();
          if (!brands.has(key)) {
            const found = await tx.brand.findFirst({ where: { nameEn: { equals: brand.name, mode: "insensitive" } } });
            // A brand of this name in Trash comes back.
            if (found?.deletedAt) await tx.brand.update({ where: { id: found.id }, data: { deletedAt: null, deleteBatchId: null } });
            brands.set(key, found?.id ?? (await tx.brand.create({ data: { nameEn: brand.name } })).id);
          }
          return brands.get(key)!;
        };

        for (const { variants, brand, ...data } of result.articles) {
          const colourIds = [...new Set(variants.map((v) => v.colourId))];
          const sizeIds = [...new Set(variants.map((v) => v.sizeId))];
          const cells: Cell[] = colourIds.flatMap((colourId) =>
            sizeIds.map((sizeId) => ({
              colourId,
              sizeId,
              was: 0,
              now: variants.find((v) => v.colourId === colourId && v.sizeId === sizeId)?.pairs ?? 0,
            })),
          );
          const article = await createArticle(
            tx,
            actor,
            { ...data, brandId: await brandId(brand), heelHeight: null, note: null, active: true },
            cells,
          );
          for (const v of variants.filter((x) => x.sku || x.barcode))
            await tx.variant.updateMany({
              where: { sizeId: v.sizeId, articleColour: { articleId: article.id, colourId: v.colourId } },
              data: { ...(v.sku && { sku: v.sku }), ...(v.barcode && { barcode: v.barcode }) },
            });
        }
        const s = summary(result);
        await writeAudit(tx, actor, request, {
          action: "import",
          entity: "article",
          after: { count: s.shoes, sizes: s.sizes, pairs: s.pairs },
        });
      },
      { timeout: 180_000, maxWait: 10_000 },
    );
  } catch (e) {
    if (e instanceof ArticleError || (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")) return fail("listChanged");
    throw e;
  }
  return { ok: true, shoes: result.articles.length };
}
