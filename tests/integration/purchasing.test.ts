import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db, type Tx } from "@/lib/db";
import { createArticle, updateArticle, type ArticleData } from "@/modules/catalog/article";
import { seedCatalogue } from "@/modules/catalog/seed";
import { isLow, lowArticles } from "@/modules/inventory/low";
import { NotEnoughPairsError, openStock, setStock } from "@/modules/inventory/stock";
import { dues } from "@/modules/purchasing/ledger";
import {
  closeRest,
  createReturn,
  PurchaseError,
  receivePurchase,
  savePayment,
  savePurchase,
  undoReceipt,
  type PurchaseCell,
  type PurchaseData,
} from "@/modules/purchasing/purchase";
import { listTrash, moveToTrash, planDelete, purgeTrash, restoreRows } from "@/modules/system/trash";
import { actor, hasDatabase, reset } from "./helpers";

const owner = actor({ id: "owner", name: "Owner" }, "admin");
const manager = actor({ id: "manager", name: "Manager" }, ["suppliers.manage", "cost.view", "inventory.manage", "bulk.delete", "ledgers.manage"]);
const day = new Date("2026-12-01T00:00:00Z");
const inTx = <T>(work: (tx: Tx) => Promise<T>) => db.$transaction(work, { timeout: 30_000 });
/** PRD 6.8: one 12-pair carton. */
const CARTON: Record<string, number> = { 39: 1, 40: 2, 41: 3, 42: 3, 43: 2, 44: 1 };

describe.skipIf(!hasDatabase)("purchases", () => {
  beforeEach(async () => {
    await reset();
    await seedCatalogue(db);
  });
  afterAll(() => db.$disconnect());

  async function parts() {
    const [chart, black, supplier, other] = await Promise.all([
      db.sizeChart.findUniqueOrThrow({ where: { nameEn: "Men" }, include: { sizes: { orderBy: { sort: "asc" } } } }),
      db.colour.findUniqueOrThrow({ where: { code: "BLK" } }),
      db.supplier.create({ data: { name: "Karim Shoes" } }),
      db.supplier.create({ data: { name: "Bata Depot" } }),
    ]);
    const size = (label: string | number) => chart.sizes.find((s) => s.label === String(label))!.id;
    const data: ArticleData = {
      number: null, nameEn: "Classic Derby", nameBn: null, gender: "men", brandId: null, categoryId: null, sizeChartId: chart.id,
      materialId: null, soleId: null, occasionId: null, seasonId: null, heelHeight: null, purchasePrice: "1500", mrp: null,
      salePrice: "2890", minPrice: null, note: null, active: true,
    };
    // Only size 42 exists on the shoe, with 4 pairs. The purchase brings the other sizes.
    const article = await inTx((tx) => createArticle(tx, owner, data, [{ colourId: black.id, sizeId: size(42), was: 0, now: 4 }]));
    const cells = (pairs: Record<string, number>, unitCost: string): PurchaseCell[] =>
      Object.entries(pairs).map(([label, count]) => ({ articleId: article.id, colourId: black.id, sizeId: size(label), pairs: count, unitCost }));
    const header: PurchaseData = {
      supplierId: supplier.id, reference: null, date: day, discount: "0", vat: "0", transport: "0", transportInBill: true, note: null,
    };
    const order = async (lines: PurchaseCell[], more: Partial<PurchaseData> = {}) =>
      (await inTx((tx) => savePurchase(tx, owner, null, { ...header, ...more }, lines))).purchase;
    const arrive = async (id: string, pairs?: Record<string, number>) => {
      const rack = await db.location.findFirstOrThrow({ where: { isDefault: true } });
      const lines = await db.purchaseLine.findMany({ where: { purchaseId: id }, include: { receiptLines: { where: { receipt: { undoneAt: null } } } } });
      const list = lines.flatMap((l) => {
        const left = l.pairs - l.receiptLines.reduce((sum, r) => sum + r.pairs, 0);
        const count = pairs ? (pairs[l.sizeLabel] ?? 0) : left;
        return count ? [{ lineId: l.id, pairs: count, locationId: rack.id }] : [];
      });
      return inTx((tx) => receivePurchase(tx, owner, id, list));
    };
    return { chart, black, supplier, other, article, data, size, cells, header, order, arrive };
  }

  const due = async (supplierId: string) => (await dues(db, [supplierId])).get(supplierId) ?? 0;
  async function stock() {
    const variants = await db.variant.findMany({ include: { size: true, balances: true }, orderBy: { size: { sort: "asc" } } });
    return Object.fromEntries(variants.map((v) => [v.size.label, v.balances.reduce((sum, b) => sum + b.pairs, 0)]));
  }
  const cost = async (label: string) => (await db.variant.findFirstOrThrow({ where: { size: { label } } })).averageCost?.toString();
  /** The two rules that must hold after everything. */
  async function booksAreRight() {
    const balances = await db.stockBalance.findMany();
    const moves = await db.stockMovement.groupBy({ by: ["variantId", "locationId", "status"], _sum: { pairs: true } });
    const key = (r: { variantId: string; locationId: string; status: string }) => `${r.variantId} ${r.locationId} ${r.status}`;
    const sums = new Map(moves.map((m) => [key(m), m._sum.pairs]));
    for (const b of balances) expect(sums.get(key(b)) ?? 0).toBe(b.pairs);
    expect(balances.every((b) => b.pairs >= 0)).toBe(true);
    for (const p of await db.purchase.findMany({ where: { deletedAt: { not: null } } }))
      expect((await db.supplierEntry.aggregate({ where: { refId: p.id }, _sum: { amount: true } }))._sum.amount?.toString() ?? "0").toBe("0");
  }

  it("turns 3 cartons into 36 pairs in the right sizes", async () => {
    const p = await parts();
    const three = Object.fromEntries(Object.entries(CARTON).map(([size, pairs]) => [size, pairs * 3]));
    const purchase = await p.order(p.cells(three, "1650"), { transport: "720" });
    expect([purchase.number.startsWith("PO-"), purchase.pairs, purchase.total.toString()]).toEqual([true, 36, "60120"]);
    // An order alone changes nothing in the shop.
    expect(await stock()).toEqual({ 39: 0, 40: 0, 41: 0, 42: 4, 43: 0, 44: 0 });
    expect(await due(p.supplier.id)).toBe(0);

    await p.arrive(purchase.id);
    expect(await stock()).toEqual({ 39: 3, 40: 6, 41: 9, 42: 13, 43: 6, 44: 3 });
    expect(await due(p.supplier.id)).toBe(6012000);
    expect(await cost("39")).toBe("1670");
    await booksAreRight();
  });

  it("mixes the new cost with the old one, as in PRD section 8", async () => {
    const p = await parts();
    await p.arrive((await p.order(p.cells({ 42: 8 }, "1650"))).id);
    expect(await cost("42")).toBe("1600");
  });

  it("receives in parts, and the due follows", async () => {
    const p = await parts();
    const { id } = await p.order(p.cells({ 41: 6, 42: 6 }, "1000"), { discount: "100" });
    await p.arrive(id, { 41: 4 });
    expect(await due(p.supplier.id)).toBe(396667);
    expect(await db.purchase.findUniqueOrThrow({ where: { id } })).toMatchObject({ pairs: 12, receivedPairs: 4 });
    await expect(p.arrive(id, { 41: 3 })).rejects.toMatchObject({ key: "tooManyPairs" });
    await p.arrive(id);
    expect(await due(p.supplier.id)).toBe(1190000);
    expect(await stock()).toMatchObject({ 41: 6, 42: 10 });
    // Two deliveries are two normal lines, not corrections.
    expect(await db.supplierEntry.count({ where: { refId: id, correction: false } })).toBe(2);
    await booksAreRight();
  });

  it("lets only one of two people receive the same pairs", async () => {
    const p = await parts();
    const { id } = await p.order(p.cells({ 41: 6 }, "1000"));
    const results = await Promise.allSettled([p.arrive(id, { 41: 6 }), p.arrive(id, { 41: 6 })]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await stock()).toMatchObject({ 41: 6 });
    expect(await due(p.supplier.id)).toBe(600000);
  });

  it("corrects cost, due and supplier when the Admin edits a received purchase", async () => {
    const p = await parts();
    const { id } = await p.order(p.cells({ 42: 8 }, "1650"));
    await p.arrive(id);
    await inTx((tx) => savePayment(tx, owner, null, { supplierId: p.supplier.id, purchaseId: id, date: day, amount: "5000", method: "bkash", reference: null, note: null }));
    const edit = (cells: PurchaseCell[], more: Partial<PurchaseData> = {}) => inTx((tx) => savePurchase(tx, owner, id, { ...p.header, ...more }, cells));
    await edit(p.cells({ 42: 8 }, "1500"));
    expect([await cost("42"), await due(p.supplier.id)]).toEqual(["1500", 700000]);
    await expect(edit(p.cells({ 42: 7 }, "1500"))).rejects.toMatchObject({ key: "belowReceived" });
    await expect(edit(p.cells({ 41: 7 }, "1500"))).rejects.toMatchObject({ key: "belowReceived" });
    await expect(edit(p.cells({ 42: 8 }, "1500"), { discount: "12001" })).rejects.toMatchObject({ key: "discountHigh" });
    expect(await stock()).toMatchObject({ 42: 12 });

    await edit(p.cells({ 42: 8 }, "1500"), { supplierId: p.other.id });
    expect([await due(p.supplier.id), await due(p.other.id)]).toEqual([0, 700000]);
    await booksAreRight();
  });

  it("undoes a delivery: pairs, cost and due go back", async () => {
    const p = await parts();
    const { id } = await p.order(p.cells({ 42: 8 }, "1650"));
    const { receipt } = await p.arrive(id);
    await inTx((tx) => undoReceipt(tx, owner, receipt.id));
    expect([await stock(), await cost("42"), await due(p.supplier.id)]).toEqual([{ 42: 4 }, "1500", 0]);
    await expect(inTx((tx) => undoReceipt(tx, owner, receipt.id))).rejects.toThrow(PurchaseError);
    await p.arrive(id);
    expect(await stock()).toEqual({ 42: 12 });
    await booksAreRight();
  });

  it("closes the rest of an order", async () => {
    const p = await parts();
    const { id } = await p.order(p.cells({ 41: 6, 42: 6 }, "1000"), { transport: "120" });
    await expect(inTx((tx) => closeRest(tx, owner, id))).rejects.toMatchObject({ key: "nothingReceived" });
    await p.arrive(id, { 41: 4 });
    expect(await cost("41")).toBe("1010");
    await inTx((tx) => closeRest(tx, owner, id));
    expect(await db.purchase.findUniqueOrThrow({ where: { id } })).toMatchObject({ pairs: 4, receivedPairs: 4 });
    // The whole transport now belongs to the 4 pairs that came.
    expect([await cost("41"), await due(p.supplier.id)]).toEqual(["1030", 412000]);
  });

  it("sends damaged pairs back for credit, never more than came", async () => {
    const p = await parts();
    const { id } = await p.order(p.cells({ 41: 6 }, "1000"));
    await p.arrive(id);
    const line = await db.purchaseLine.findFirstOrThrow({ where: { purchaseId: id } });
    const back = (pairs: number, fromStatus: "available" | "damaged") =>
      inTx((tx) => createReturn(tx, owner, id, { date: day, reason: "Glue", fromStatus, lines: [{ lineId: line.id, pairs, credit: "950" }] }));
    await expect(back(2, "damaged")).rejects.toThrow(NotEnoughPairsError);
    const rack = await db.location.findFirstOrThrow({ where: { isDefault: true } });
    await inTx(async (tx) => {
      const book = await openStock(tx, owner, [line.variantId!]);
      book.takeFrom(line.variantId!, rack.id, "available", 2, { type: "status" });
      book.put(line.variantId!, rack.id, "damaged", 2, { type: "status" });
      await book.save();
    });
    const { made } = await back(2, "damaged");
    expect([made.number.startsWith("SR-"), await stock(), await due(p.supplier.id)]).toEqual([true, { 41: 4, 42: 4 }, 410000]);
    await expect(back(5, "available")).rejects.toMatchObject({ key: "tooManyPairs" });
    const [receipt] = await db.receipt.findMany();
    await expect(inTx((tx) => undoReceipt(tx, owner, receipt.id))).rejects.toMatchObject({ key: "returnedPairs" });
    await booksAreRight();
  });

  it("deletes a purchase with its payment and return, and restores all numbers", async () => {
    const p = await parts();
    const { id } = await p.order(p.cells({ 41: 6, 42: 8 }, "1650"));
    await p.arrive(id);
    const line = await db.purchaseLine.findFirstOrThrow({ where: { purchaseId: id, sizeLabel: "41" } });
    await inTx((tx) => createReturn(tx, owner, id, { date: day, reason: "Wrong", fromStatus: "available", lines: [{ lineId: line.id, pairs: 1, credit: "1650" }] }));
    await inTx((tx) => savePayment(tx, owner, null, { supplierId: p.supplier.id, purchaseId: id, date: day, amount: "5000", method: "cash", reference: null, note: null }));
    const before = { stock: await stock(), due: await due(p.supplier.id), cost: await cost("42") };
    expect(before).toEqual({ stock: { 41: 5, 42: 12 }, due: 1645000, cost: "1600" });

    const scope = { ids: [id] };
    expect((await planDelete(db, manager, "purchase", scope)).skipped[0].reason).toBe("adminOnly");
    const plan = await planDelete(db, owner, "purchase", scope);
    expect(plan).toMatchObject({ effects: { stockOut: 13, dueDown: 1645000 }, skipped: [] });
    expect(plan.linked).toHaveLength(2);
    await inTx((tx) => moveToTrash(tx, owner, "purchase", plan.remove));
    expect({ stock: await stock(), due: await due(p.supplier.id), cost: await cost("42") }).toEqual({ stock: { 41: 0, 42: 4 }, due: 0, cost: "1500" });
    await booksAreRight();

    expect(await listTrash(db, manager)).toEqual([]);
    const batches = await listTrash(db, owner);
    expect(batches.map((b) => [b.entity, b.rows.length])).toEqual([["purchase", 1]]);
    await inTx((tx) => restoreRows(tx, owner, batches[0]));
    expect({ stock: await stock(), due: await due(p.supplier.id), cost: await cost("42") }).toEqual(before);
    await booksAreRight();
  });

  it("keeps a purchase whose pairs have left the shop, also when several are deleted together", async () => {
    const p = await parts();
    const first = await p.order(p.cells({ 41: 6 }, "1000"));
    await p.arrive(first.id);
    const second = await p.order(p.cells({ 41: 6 }, "1000"));
    await p.arrive(second.id);
    const variant = await db.variant.findFirstOrThrow({ where: { size: { label: "41" } } });
    await inTx((tx) => setStock(tx, owner, [{ variantId: variant.id, was: 12, now: 8, unitCost: null }]));
    const plan = await planDelete(db, owner, "purchase", { all: true, q: "" });
    expect([plan.remove.length, plan.skipped.map((s) => s.reason)]).toEqual([1, ["pairsGone"]]);
  });

  it("writes off the due of a supplier only for the Admin, and keeps a used supplier in Trash", async () => {
    const p = await parts();
    const { id } = await p.order(p.cells({ 41: 1 }, "1000"));
    await p.arrive(id);
    const all = { all: true, q: "" } as const;
    expect((await planDelete(db, manager, "supplier", all)).skipped).toMatchObject([{ label: "Karim Shoes", reason: "hasDue" }]);
    const plan = await planDelete(db, owner, "supplier", all);
    expect(plan.effects).toEqual({ writtenOff: 100000 });
    await inTx((tx) => moveToTrash(tx, owner, "supplier", plan.remove));
    expect((await inTx((tx) => purgeTrash(tx, new Date()))).count).toBe(1);
    expect((await db.supplier.findMany()).map((s) => s.name)).toEqual(["Karim Shoes"]);
  });

  it("keeps the ledger append-only, and the names after a shoe is deleted for good", async () => {
    const p = await parts();
    const { id } = await p.order(p.cells({ 41: 2 }, "1000"));
    await p.arrive(id);
    await expect(db.supplierEntry.deleteMany()).rejects.toThrow(/append-only/);
    await expect(db.supplierEntry.updateMany({ data: { amount: "1" } })).rejects.toThrow(/append-only/);
    const drop = p.cells({ 42: 1 }, "0").map((c) => ({ colourId: c.colourId, sizeId: c.sizeId, was: 4, now: 4 }));
    const removeSize = () => inTx((tx) => updateArticle(tx, owner, p.article.id, p.data, drop));
    await expect(removeSize()).rejects.toMatchObject({ key: "sizeHasStock" });
    const bought = await db.variant.findFirstOrThrow({ where: { size: { label: "41" } } });
    await inTx((tx) => setStock(tx, owner, [{ variantId: bought.id, was: 2, now: 0, unitCost: null }]));
    await expect(removeSize()).rejects.toMatchObject({ key: "sizeBought" });
    await inTx((tx) => moveToTrash(tx, owner, "article", [{ id: p.article.id, label: "x" }]));
    await inTx((tx) => purgeTrash(tx, new Date()));
    expect(await db.purchaseLine.findFirstOrThrow()).toMatchObject({ variantId: null, articleName: "Classic Derby", sizeLabel: "41" });
    // Deleting the purchase still settles the due.
    await inTx((tx) => moveToTrash(tx, owner, "purchase", [{ id, label: "x" }]));
    expect(await due(p.supplier.id)).toBe(0);
  });

  it("takes pairs from any rack when a total is corrected, and lists low sizes", async () => {
    const p = await parts();
    const store = await db.location.findFirstOrThrow({ where: { isDefault: true } });
    const rack = await db.location.create({ data: { branchId: store.branchId, code: "Store-R1" } });
    const [v] = await db.variant.findMany({ include: { balances: true } });
    await inTx(async (tx) => {
      const book = await openStock(tx, owner, [v.id]);
      book.takeFrom(v.id, store.id, "available", 1, { type: "transfer" });
      book.put(v.id, rack.id, "available", 1, { type: "transfer" });
      expect(() => book.takeFrom(v.id, store.id, "available", 9, { type: "transfer" })).toThrow(NotEnoughPairsError);
      await book.save();
    });
    expect((await planDelete(db, owner, "location", { all: true, q: "" })).skipped.map((s) => s.reason)).toEqual(["defaultRack", "rackHasPairs"]);
    expect(await lowArticles(db)).toEqual([]);
    await inTx((tx) => setStock(tx, owner, [{ variantId: v.id, was: 4, now: 1, unitCost: null }]));
    expect(await stock()).toEqual({ 42: 1 });
    expect([await lowArticles(db), isLow(1, null, null), isLow(2, null, null)]).toEqual([[p.article.id], true, false]);
    const men = await db.category.findFirstOrThrow({ where: { nameEn: "Men", parentId: null }, include: { children: true } });
    await db.category.update({ where: { id: men.id }, data: { reorderLevel: 0 } });
    await db.article.update({ where: { id: p.article.id }, data: { categoryId: men.children[0].id } });
    expect(await lowArticles(db)).toEqual([]);
    await booksAreRight();
  });
});
