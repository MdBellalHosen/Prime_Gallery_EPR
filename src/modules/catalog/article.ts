import { Prisma } from "@/generated/prisma/client";
import type { Tx } from "@/lib/db";
import { setStock, type StockEdit } from "@/modules/inventory/stock";
import { GENDER_LETTER, type Gender } from "./list-kinds";

export class ArticleError extends Error {
  constructor(
    readonly key: "alreadyUsed" | "inTrash" | "sizeHasStock" | "sizeBought" | "notFound",
    readonly field?: string,
  ) {
    super(key);
  }
}

/** Everything about a shoe, already checked. `purchasePrice` is undefined when the user may not see cost. */
export type ArticleData = {
  number: string | null;
  nameEn: string;
  nameBn: string | null;
  gender: Gender;
  brandId: string | null;
  categoryId: string | null;
  sizeChartId: string;
  materialId: string | null;
  soleId: string | null;
  occasionId: string | null;
  seasonId: string | null;
  heelHeight: string | null;
  purchasePrice?: string | null;
  mrp: string | null;
  salePrice: string;
  minPrice: string | null;
  note: string | null;
  active: boolean;
};

/** One box of the colour × size grid. `was` is the stock the user saw, 0 for a new pair. */
export type Cell = { colourId: string; sizeId: string; was: number; now: number };

export const makeSku = (number: string, colourCode: string, size: string) =>
  `${number}-${colourCode}-${size.toUpperCase().replace(/\s+/g, "")}`;

async function next(tx: Tx, sequence: "article_number_seq" | "barcode_seq", count = 1) {
  const rows = await tx.$queryRaw<{ n: bigint }[]>`
    SELECT nextval(${sequence}::regclass) AS n FROM generate_series(1, ${count}::int)`;
  return rows.map((r) => String(r.n));
}

/** PG-M-1001, skipping numbers the shop has typed itself. */
async function newNumber(tx: Tx, gender: Gender) {
  for (;;) {
    const [n] = await next(tx, "article_number_seq");
    const number = `PG-${GENDER_LETTER[gender]}-${n}`;
    if (!(await tx.article.findUnique({ where: { number } }))) return number;
  }
}

async function claimNumber(tx: Tx, number: string, id?: string) {
  const taken = await tx.article.findUnique({ where: { number } });
  if (taken && taken.id !== id) throw new ArticleError(taken.deletedAt ? "inTrash" : "alreadyUsed", "number");
}

/** Creates the variants that are still missing, each with its own SKU and barcode. The colours must be on the shoe. */
export async function addVariants(tx: Tx, articleId: string, cells: { colourId: string; sizeId: string }[]) {
  // Two people adding the same size wait for each other here.
  await tx.$queryRaw`SELECT id FROM articles WHERE id = ${articleId} FOR UPDATE`;
  const article = await tx.article.findUnique({
    where: { id: articleId },
    select: { number: true, sizeChart: { select: { sizes: true } }, colours: { include: { colour: true, variants: { select: { sizeId: true } } } } },
  });
  const missing = cells.flatMap(({ colourId, sizeId }) => {
    const link = article?.colours.find((l) => l.colourId === colourId);
    const size = article?.sizeChart.sizes.find((s) => s.id === sizeId);
    if (!article || !link || !size || link.variants.some((v) => v.sizeId === sizeId)) return [];
    return [{ articleColourId: link.id, sizeId, sku: makeSku(article.number, link.colour.code, size.label) }];
  });
  if (!missing.length) return;
  const barcodes = await next(tx, "barcode_seq", missing.length);
  await tx.variant.createMany({ data: missing.map((v, i) => ({ ...v, barcode: barcodes[i] })) });
}

async function applyStock(tx: Tx, actor: { id: string; name: string }, articleId: string, cells: Cell[]) {
  const [article, variants] = await Promise.all([
    tx.article.findUniqueOrThrow({ where: { id: articleId }, select: { purchasePrice: true } }),
    tx.variant.findMany({
      where: { articleColour: { articleId } },
      select: { id: true, sizeId: true, articleColour: { select: { colourId: true } } },
    }),
  ]);
  const edits: StockEdit[] = [];
  for (const cell of cells) {
    const variant = variants.find((v) => v.sizeId === cell.sizeId && v.articleColour.colourId === cell.colourId);
    if (variant) edits.push({ variantId: variant.id, was: cell.was, now: cell.now, unitCost: article.purchasePrice });
  }
  return setStock(tx, actor, edits);
}

const unique = (list: string[]) => [...new Set(list)];

export async function createArticle(tx: Tx, actor: { id: string; name: string }, data: ArticleData, cells: Cell[]) {
  if (data.number) await claimNumber(tx, data.number);
  const number = data.number ?? (await newNumber(tx, data.gender));
  const colourIds = unique(cells.map((c) => c.colourId));
  const article = await tx.article.create({
    data: { ...data, number, colours: { create: colourIds.map((colourId, sort) => ({ colourId, sort })) } },
  });
  await addVariants(tx, article.id, cells);
  await applyStock(tx, actor, article.id, cells);
  return article;
}

/** `cells: null` leaves colours, sizes and stock alone. Returns photo files to remove from disk after saving. */
export async function updateArticle(
  tx: Tx,
  actor: { id: string; name: string },
  id: string,
  data: ArticleData,
  cells: Cell[] | null,
) {
  await tx.$queryRaw`SELECT id FROM articles WHERE id = ${id} FOR UPDATE`;
  const old = await tx.article.findUnique({
    where: { id, deletedAt: null },
    include: {
      colours: { include: { colour: true, images: true, variants: { include: { size: true, balances: true } } } },
    },
  });
  if (!old) throw new ArticleError("notFound");
  const number = data.number ?? old.number;
  await claimNumber(tx, number, id);
  const removedFiles: string[] = [];

  if (cells) {
    const colourIds = unique(cells.map((c) => c.colourId));
    const sizeIds = unique(cells.map((c) => c.sizeId));
    const going = old.colours.flatMap((c) =>
      c.variants.filter((v) => !colourIds.includes(c.colourId) || !sizeIds.includes(v.sizeId)),
    );
    // A size with pairs on the shelf cannot simply disappear.
    if (going.some((v) => v.balances.some((b) => b.pairs !== 0))) throw new ArticleError("sizeHasStock");
    // Its purchase and its stock movements must stay readable.
    const used = { where: { variantId: { in: going.map((v) => v.id) } } };
    if ((await tx.purchaseLine.count(used)) || (await tx.saleLine.count(used))) throw new ArticleError("sizeBought");
    await tx.variant.deleteMany({ where: { id: { in: going.map((v) => v.id) } } });
    const goneColours = old.colours.filter((c) => !colourIds.includes(c.colourId));
    removedFiles.push(...goneColours.flatMap((c) => c.images.map((i) => i.key)));
    await tx.articleColour.deleteMany({ where: { id: { in: goneColours.map((c) => c.id) } } });
    for (const [sort, colourId] of colourIds.entries())
      await tx.articleColour.upsert({
        where: { articleId_colourId: { articleId: id, colourId } },
        update: { sort },
        create: { articleId: id, colourId, sort },
      });
  }

  const article = await tx.article.update({ where: { id }, data: { ...data, number } });

  // A new article number also goes into every SKU that was made automatically.
  if (number !== old.number)
    for (const c of old.colours)
      for (const v of c.variants)
        if (v.sku === makeSku(old.number, c.colour.code, v.size.label))
          await tx.variant.updateMany({ where: { id: v.id }, data: { sku: makeSku(number, c.colour.code, v.size.label) } });

  let stockChanges = 0;
  if (cells) {
    await addVariants(tx, id, cells);
    stockChanges = await applyStock(tx, actor, id, cells);
  }
  return { old, article, stockChanges, removedFiles };
}

/** What the audit log keeps about a shoe. The audit page hides `purchasePrice` from people without cost access. */
export function auditArticle(a: {
  number: string;
  nameEn: string;
  nameBn: string | null;
  gender: string;
  purchasePrice: Prisma.Decimal | null;
  mrp: Prisma.Decimal | null;
  salePrice: Prisma.Decimal;
  minPrice: Prisma.Decimal | null;
  active: boolean;
}) {
  return {
    number: a.number,
    nameEn: a.nameEn,
    nameBn: a.nameBn,
    gender: a.gender,
    purchasePrice: a.purchasePrice?.toString() ?? null,
    mrp: a.mrp?.toString() ?? null,
    salePrice: a.salePrice.toString(),
    minPrice: a.minPrice?.toString() ?? null,
    active: a.active,
  };
}
