import type { Prisma } from "@/generated/prisma/client";
import type { Tx } from "@/lib/db";
import type { Candidate, TrashHandler } from "@/modules/system/trash";
import type { AttributeKind } from "./list-kinds";

const contains = (q: string) => ({ contains: q, mode: "insensitive" as const });
const byName = (q: string) => (q ? { OR: [{ nameEn: contains(q) }, { nameBn: contains(q) }] } : {});
const only = (ids?: string[]) => (ids ? { id: { in: ids } } : {});
const inTrash = { deletedAt: { not: null } };
const old = (before: Date) => ({ deletedAt: { lte: before } });
const live = { deletedAt: null };

/** From the start of the name: "men" must not find Women, because Delete all uses the same search. */
const mainNamed = (q: string): Prisma.CategoryWhereInput => ({
  parentId: null,
  OR: [{ nameEn: { startsWith: q, mode: "insensitive" } }, { nameBn: { startsWith: q } }],
});

/** Finds a shoe by either name, number, brand, category, SKU or barcode (PRD UI-08). */
export function articleWhere(q: string): Prisma.ArticleWhereInput {
  return {
    ...live,
    ...(q && {
      OR: [
        { number: contains(q) },
        { nameEn: contains(q) },
        { nameBn: contains(q) },
        { brand: { ...live, ...byName(q) } },
        { category: { ...live, parentId: { not: null }, ...byName(q) } },
        { category: { ...live, ...mainNamed(q) } },
        { category: { ...live, parent: mainNamed(q) } },
        { colours: { some: { variants: { some: { OR: [{ sku: contains(q) }, { barcode: q }] } } } } },
      ],
    }),
  };
}

export const brandWhere = (q: string): Prisma.BrandWhereInput => ({ ...live, ...byName(q) });
export const colourWhere = (q: string): Prisma.ColourWhereInput => ({
  ...live,
  ...(q && { OR: [{ nameEn: contains(q) }, { nameBn: contains(q) }, { code: contains(q) }] }),
});
export const sizeChartWhere = (q: string): Prisma.SizeChartWhereInput => ({ ...live, ...byName(q) });
export const categoryWhere = (q: string): Prisma.CategoryWhereInput => ({
  ...live,
  ...(q && { OR: [{ nameEn: contains(q) }, { nameBn: contains(q) }, { parent: byName(q) }] }),
});
export const attributeWhere = (kind: AttributeKind, q: string): Prisma.AttributeWhereInput => ({
  kind,
  ...live,
  ...byName(q),
});

/** Pairs in the shop for each article, all statuses together. */
export async function pairsByArticle(tx: Tx, ids?: string[]) {
  const rows = await tx.stockBalance.findMany({
    where: { pairs: { not: 0 }, ...(ids && { variant: { articleColour: { articleId: { in: ids } } } }) },
    select: { pairs: true, variant: { select: { articleColour: { select: { articleId: true } } } } },
  });
  const total = new Map<string, number>();
  for (const r of rows) {
    const id = r.variant.articleColour.articleId;
    total.set(id, (total.get(id) ?? 0) + r.pairs);
  }
  return total;
}

export const articleTrash: TrashHandler = {
  async candidates(tx, actor, q, ids) {
    const [articles, pairs] = await Promise.all([
      tx.article.findMany({
        where: { AND: [articleWhere(q), only(ids)] },
        select: { id: true, number: true, nameEn: true },
        orderBy: { number: "asc" },
      }),
      pairsByArticle(tx, ids),
    ]);
    return articles.map((a): Candidate => {
      const stock = pairs.get(a.id) ?? 0;
      // The Admin may delete a shoe together with its stock. Others clear the stock first (PRD 6.17).
      return { id: a.id, label: `${a.nameEn} (${a.number})`, effects: { stockOut: stock }, reason: stock && !actor.isAdmin ? "hasStock" : null };
    });
  },
  async trashed(tx) {
    const articles = await tx.article.findMany({ where: inTrash });
    return articles.map((a) => ({ id: a.id, label: `${a.nameEn} (${a.number})`, batchId: a.deleteBatchId!, blocked: null }));
  },
  mark: (tx, where, data) => tx.article.updateMany({ where, data }),
  async purge(tx, before) {
    const images = await tx.articleImage.findMany({ where: { articleColour: { article: old(before) } }, select: { key: true } });
    const { count } = await tx.article.deleteMany({ where: old(before) });
    return { count, files: images.map((i) => i.key) };
  },
};

/** Shared by all pick lists: staff may delete what no shoe uses, the Admin may delete any of them. */
const listReason = (actor: { isAdmin: boolean }, shoes: number) => (shoes && !actor.isAdmin ? ("inUse" as const) : null);

export const brandTrash: TrashHandler = {
  async candidates(tx, actor, q, ids) {
    const rows = await tx.brand.findMany({
      where: { AND: [brandWhere(q), only(ids)] },
      include: { _count: { select: { articles: { where: live } } } },
      orderBy: { nameEn: "asc" },
    });
    return rows.map((r) => ({ id: r.id, label: r.nameEn, reason: listReason(actor, r._count.articles) }));
  },
  async trashed(tx) {
    const rows = await tx.brand.findMany({ where: inTrash });
    return rows.map((r) => ({ id: r.id, label: r.nameEn, batchId: r.deleteBatchId!, blocked: null }));
  },
  mark: (tx, where, data) => tx.brand.updateMany({ where, data }),
  purge: (tx, before) => tx.brand.deleteMany({ where: old(before) }),
};

const categoryLabel = (c: { nameEn: string; parent: { nameEn: string } | null }) =>
  c.parent ? `${c.parent.nameEn} › ${c.nameEn}` : c.nameEn;

export const categoryTrash: TrashHandler = {
  async candidates(tx, actor, q, ids) {
    const rows = await tx.category.findMany({
      where: { AND: [categoryWhere(q), only(ids)] },
      include: {
        parent: true,
        children: { where: live, select: { id: true } },
        _count: { select: { articles: { where: live } } },
      },
      orderBy: [{ sort: "asc" }, { nameEn: "asc" }],
    });
    const going = new Set(rows.filter((r) => !listReason(actor, r._count.articles)).map((r) => r.id));
    return rows.map((r) => ({
      id: r.id,
      label: categoryLabel(r),
      // A main category goes only together with everything under it.
      reason: listReason(actor, r._count.articles) ?? (r.children.every((c) => going.has(c.id)) ? null : "hasChildren"),
    }));
  },
  async trashed(tx) {
    const rows = await tx.category.findMany({ where: inTrash, include: { parent: true } });
    return rows.map((r) => ({
      id: r.id,
      label: categoryLabel(r),
      batchId: r.deleteBatchId!,
      // Restoring both together is fine.
      blocked: r.parent?.deletedAt && r.parent.deleteBatchId !== r.deleteBatchId ? "parentInTrash" : null,
    }));
  },
  async mark(tx, where, data) {
    await tx.category.updateMany({ where, data });
    // One sub-category restored alone brings its main category back too.
    if (!data.deletedAt)
      await tx.category.updateMany({ where: { deletedAt: { not: null }, children: { some: { id: where.id } } }, data });
  },
  purge: (tx, before) => tx.category.deleteMany({ where: old(before) }),
};

export const colourTrash: TrashHandler = {
  async candidates(tx, actor, q, ids) {
    const rows = await tx.colour.findMany({
      where: { AND: [colourWhere(q), only(ids)] },
      include: { _count: { select: { articles: { where: { article: live } } } } },
      orderBy: { nameEn: "asc" },
    });
    return rows.map((r) => ({ id: r.id, label: r.nameEn, reason: listReason(actor, r._count.articles) }));
  },
  async trashed(tx) {
    const rows = await tx.colour.findMany({ where: inTrash });
    return rows.map((r) => ({ id: r.id, label: r.nameEn, batchId: r.deleteBatchId!, blocked: null }));
  },
  mark: (tx, where, data) => tx.colour.updateMany({ where, data }),
  // A shoe still needs its colour, so a used colour waits in Trash.
  purge: (tx, before) => tx.colour.deleteMany({ where: { ...old(before), articles: { none: {} } } }),
};

export const sizeChartTrash: TrashHandler = {
  async candidates(tx, actor, q, ids) {
    const rows = await tx.sizeChart.findMany({
      where: { AND: [sizeChartWhere(q), only(ids)] },
      include: { _count: { select: { articles: { where: live } } } },
      orderBy: { createdAt: "asc" },
    });
    return rows.map((r) => ({ id: r.id, label: r.nameEn, reason: listReason(actor, r._count.articles) }));
  },
  async trashed(tx) {
    const rows = await tx.sizeChart.findMany({ where: inTrash });
    return rows.map((r) => ({ id: r.id, label: r.nameEn, batchId: r.deleteBatchId!, blocked: null }));
  },
  mark: (tx, where, data) => tx.sizeChart.updateMany({ where, data }),
  purge: (tx, before) => tx.sizeChart.deleteMany({ where: { ...old(before), articles: { none: {} } } }),
};

export const sizeRunWhere = (q: string): Prisma.SizeRunWhereInput => ({ ...live, ...byName(q) });

export const sizeRunTrash: TrashHandler = {
  async candidates(tx, _actor, q, ids) {
    const rows = await tx.sizeRun.findMany({ where: { AND: [sizeRunWhere(q), only(ids)] }, orderBy: { nameEn: "asc" } });
    return rows.map((r) => ({ id: r.id, label: r.nameEn, reason: null }));
  },
  async trashed(tx) {
    const rows = await tx.sizeRun.findMany({ where: inTrash });
    return rows.map((r) => ({ id: r.id, label: r.nameEn, batchId: r.deleteBatchId!, blocked: null }));
  },
  mark: (tx, where, data) => tx.sizeRun.updateMany({ where, data }),
  purge: (tx, before) => tx.sizeRun.deleteMany({ where: old(before) }),
};

export const attributeTrash = (kind: AttributeKind): TrashHandler => {
  const uses = { asMaterial: { where: live }, asSole: { where: live }, asOccasion: { where: live }, asSeason: { where: live } };
  return {
    async candidates(tx, actor, q, ids) {
      const rows = await tx.attribute.findMany({
        where: { AND: [attributeWhere(kind, q), only(ids)] },
        include: { _count: { select: uses } },
        orderBy: { nameEn: "asc" },
      });
      return rows.map((r) => ({
        id: r.id,
        label: r.nameEn,
        reason: listReason(actor, Object.values(r._count).reduce((a, b) => a + b, 0)),
      }));
    },
    async trashed(tx) {
      const rows = await tx.attribute.findMany({ where: { kind, ...inTrash } });
      return rows.map((r) => ({ id: r.id, label: r.nameEn, batchId: r.deleteBatchId!, blocked: null }));
    },
    mark: (tx, where, data) => tx.attribute.updateMany({ where: { kind, ...where }, data }),
    purge: (tx, before) => tx.attribute.deleteMany({ where: { kind, ...old(before) } }),
  };
};
