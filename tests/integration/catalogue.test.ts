import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { ArticleError, createArticle, updateArticle, type ArticleData, type Cell } from "@/modules/catalog/article";
import { seedCatalogue } from "@/modules/catalog/seed";
import { articleWhere } from "@/modules/catalog/trash";
import { setStock, StockChangedError } from "@/modules/inventory/stock";
import { listTrash, moveToTrash, planDelete, purgeTrash, restoreRows } from "@/modules/system/trash";
import { actor, hasDatabase, reset } from "./helpers";

const owner = actor({ id: "owner", name: "Owner" }, "admin");
const keeper = actor({ id: "keeper", name: "Keeper" }, ["products.manage", "categories.manage", "inventory.manage"]);

describe.skipIf(!hasDatabase)("shoes", () => {
  beforeEach(async () => {
    await reset();
    await seedCatalogue(db);
  });
  afterAll(() => db.$disconnect());

  async function parts() {
    const [chart, colours, category] = await Promise.all([
      db.sizeChart.findUniqueOrThrow({ where: { nameEn: "Men" }, include: { sizes: { orderBy: { sort: "asc" } } } }),
      db.colour.findMany({ where: { code: { in: ["BLK", "TAN", "BRN"] } }, orderBy: { code: "asc" } }),
      db.category.findFirstOrThrow({ where: { nameEn: "Formal", parent: { nameEn: "Men" } } }),
    ]);
    const data: ArticleData = {
      number: null,
      nameEn: "Classic Derby",
      nameBn: "ক্লাসিক ডার্বি",
      gender: "men",
      brandId: null,
      categoryId: category.id,
      sizeChartId: chart.id,
      materialId: null,
      soleId: null,
      occasionId: null,
      seasonId: null,
      heelHeight: null,
      purchasePrice: "1500",
      mrp: null,
      salePrice: "2890",
      minPrice: null,
      note: null,
      active: true,
    };
    const cells = (now: number, was = 0): Cell[] =>
      colours.flatMap((c) => chart.sizes.map((s) => ({ colourId: c.id, sizeId: s.id, was, now })));
    return { chart, colours, category, data, cells };
  }
  const add = async (p: Awaited<ReturnType<typeof parts>>, now = 2, data: Partial<ArticleData> = {}) =>
    db.$transaction((tx) => createArticle(tx, owner, { ...p.data, ...data }, p.cells(now)));
  const pairs = async () => (await db.stockBalance.aggregate({ _sum: { pairs: true } }))._sum.pairs ?? 0;

  it("makes 21 sizes with their own SKU, barcode and opening stock", async () => {
    const p = await parts();
    const article = await add(p);
    expect(article.number).toMatch(/^PG-M-\d{4,}$/);
    const variants = await db.variant.findMany({ include: { movements: true } });
    expect(variants).toHaveLength(21);
    expect(new Set(variants.map((v) => v.barcode)).size).toBe(21);
    expect(variants.map((v) => v.sku)).toContain(`${article.number}-BLK-42`);
    expect(variants.every((v) => v.movements.length === 1 && v.movements[0].type === "opening")).toBe(true);
    expect(variants[0].averageCost?.toString()).toBe("1500");
    expect(await pairs()).toBe(42);
  });

  it("keeps the balance equal to the sum of the movements", async () => {
    const p = await parts();
    const article = await add(p);
    await db.$transaction((tx) => updateArticle(tx, owner, article.id, { ...p.data, purchasePrice: "1650" }, p.cells(5, 2)));
    await db.$transaction((tx) => updateArticle(tx, owner, article.id, p.data, p.cells(1, 5)));
    const sum = await db.stockMovement.aggregate({ _sum: { pairs: true } });
    expect([await pairs(), sum._sum.pairs]).toEqual([21, 21]);
    // 2 pairs at 1500 and 3 at 1650. Taking pairs out does not change the average.
    const [variant] = await db.variant.findMany({ take: 1 });
    expect(variant.averageCost?.toString()).toBe("1590");
  });

  it("lets only one of two people change the same stock", async () => {
    const p = await parts();
    await add(p);
    const [v] = await db.variant.findMany({ take: 1 });
    const edit = (now: number) =>
      db.$transaction((tx) => setStock(tx, owner, [{ variantId: v.id, was: 2, now, unitCost: null }]));
    const results = await Promise.allSettled([edit(5), edit(9)]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(results.find((r) => r.status === "rejected")?.reason).toBeInstanceOf(StockChangedError);
  });

  it("does not drop a size that still has pairs", async () => {
    const p = await parts();
    const article = await add(p);
    const without = (now: number, was: number) => p.cells(now, was).filter((c) => c.sizeId !== p.chart.sizes[0].id);
    const save = (cells: Cell[]) => db.$transaction((tx) => updateArticle(tx, owner, article.id, p.data, cells));
    await expect(save(without(2, 2))).rejects.toThrow(ArticleError);
    expect(await db.variant.count()).toBe(21);
    await save(p.cells(0, 2));
    await save(without(0, 0));
    expect(await db.variant.count()).toBe(18);
  });

  it("puts a new article number into the SKUs, except those typed by hand", async () => {
    const p = await parts();
    const article = await add(p, 0);
    const [own] = await db.variant.findMany({ take: 1 });
    await db.variant.update({ where: { id: own.id }, data: { sku: "MY-CODE" } });
    await db.$transaction((tx) => updateArticle(tx, owner, article.id, { ...p.data, number: "DERBY-1" }, null));
    const skus = (await db.variant.findMany()).map((v) => v.sku);
    expect(skus.filter((s) => s.startsWith("DERBY-1-"))).toHaveLength(20);
    expect(skus).toContain("MY-CODE");
  });

  it("finds a shoe by either name, category, SKU and barcode", async () => {
    const p = await parts();
    const article = await add(p);
    const [v] = await db.variant.findMany({ take: 1 });
    for (const q of ["derby", "ডার্বি", "ফরমাল", article.number.toLowerCase(), v.sku, v.barcode])
      expect(await db.article.count({ where: articleWhere(q) }), q).toBe(1);
    expect(await db.article.count({ where: articleWhere("sandal") })).toBe(0);
  });

  it("keeps Men and Women apart in a search, because Delete all follows the search", async () => {
    const p = await parts();
    await add(p, 0);
    const heel = await db.category.findFirstOrThrow({ where: { nameEn: "Heel", parent: { nameEn: "Women" } } });
    await add(p, 0, { nameEn: "Party Heel", nameBn: null, gender: "women", categoryId: heel.id });
    const found = async (q: string) => (await db.article.findMany({ where: articleWhere(q) })).map((a) => a.nameEn);
    expect(await found("men")).toEqual(["Classic Derby"]);
    expect(await found("Women")).toEqual(["Party Heel"]);
    expect(await found("মহিলা")).toEqual(["Party Heel"]);
  });

  it("only lets the Admin delete a shoe that has stock, and brings the stock back with it", async () => {
    const p = await parts();
    const article = await add(p);
    const all = { all: true, q: "" } as const;
    expect((await planDelete(db, keeper, "article", all)).skipped[0].reason).toBe("hasStock");
    const plan = await planDelete(db, owner, "article", all);
    expect([plan.remove.length, plan.effects.stockOut]).toEqual([1, 42]);
    await moveToTrash(db, owner, "article", plan.remove);
    expect(await db.article.count({ where: articleWhere("") })).toBe(0);
    await expect(add(p, 1, { number: article.number })).rejects.toMatchObject({ key: "inTrash" });
    await restoreRows(db, owner, (await listTrash(db, owner))[0]);
    expect(await db.article.count({ where: articleWhere("") })).toBe(1);
    expect(await pairs()).toBe(42);
  });

  it("refuses to change a movement, but removes it with its shoe", async () => {
    const p = await parts();
    const article = await add(p);
    await expect(db.stockMovement.deleteMany()).rejects.toThrow(/append-only/);
    await expect(db.stockMovement.updateMany({ data: { pairs: 1 } })).rejects.toThrow(/append-only/);
    const link = await db.articleColour.findFirstOrThrow({ where: { articleId: article.id } });
    await db.articleImage.create({ data: { articleColourId: link.id, key: "abc" } });
    await moveToTrash(db, owner, "article", [{ id: article.id, label: "x" }]);
    const gone = await purgeTrash(db, new Date());
    expect(gone).toEqual({ count: 1, files: ["abc"] });
    expect(await db.stockMovement.count()).toBe(0);
  });
});

describe.skipIf(!hasDatabase)("shoe lists in Trash", () => {
  beforeEach(async () => {
    await reset();
    await seedCatalogue(db);
  });

  it("takes a main category only together with its sub-categories", async () => {
    const men = await db.category.findFirstOrThrow({ where: { nameEn: "Men" }, include: { children: true } });
    const alone = await planDelete(db, owner, "category", { ids: [men.id] });
    expect(alone.skipped[0].reason).toBe("hasChildren");
    const together = await planDelete(db, owner, "category", { ids: [men.id, ...men.children.map((c) => c.id)] });
    expect(together.remove).toHaveLength(10);

    // One sub-category brings its main category back.
    await moveToTrash(db, owner, "category", together.remove);
    const [batch] = await listTrash(db, owner, { rowId: men.children[0].id });
    await restoreRows(db, owner, batch);
    expect(await db.category.count({ where: { deletedAt: null, OR: [{ id: men.id }, { parentId: men.id }] } })).toBe(2);
  });

  it("keeps a used colour in Trash, because its shoe needs it", async () => {
    const chart = await db.sizeChart.findUniqueOrThrow({ where: { nameEn: "Free size" }, include: { sizes: true } });
    const black = await db.colour.findUniqueOrThrow({ where: { code: "BLK" } });
    await db.article.create({
      data: { number: "X1", nameEn: "Belt", gender: "unisex", sizeChartId: chart.id, salePrice: "500", colours: { create: { colourId: black.id } } },
    });
    expect((await planDelete(db, keeper, "colour", { ids: [black.id] })).skipped[0].reason).toBe("inUse");
    const all = await planDelete(db, owner, "colour", { all: true, q: "" });
    await moveToTrash(db, owner, "colour", all.remove);
    expect((await purgeTrash(db, new Date())).count).toBe(all.remove.length - 1);
    expect(await db.colour.count()).toBe(1);
  });

  it("does not bring back a list the shop has changed", async () => {
    await db.colour.deleteMany({ where: { code: { not: "BLK" } } });
    await seedCatalogue(db);
    expect(await db.colour.count()).toBe(1);
  });
});
