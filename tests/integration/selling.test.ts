import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db, type Tx } from "@/lib/db";
import { toPoisha } from "@/lib/poisha";
import { uuid } from "@/lib/uuid";
import type { Permission } from "@/modules/access/permissions";
import { cashOf, closeShift, openShift, openShiftOf } from "@/modules/cash/shift";
import { createArticle, updateArticle, type ArticleData } from "@/modules/catalog/article";
import { seedCatalogue } from "@/modules/catalog/seed";
import { openStock } from "@/modules/inventory/stock";
import { findPair, findShoes, similarShoes } from "@/modules/selling/find";
import { holdBill, recallBill, releaseExpired } from "@/modules/selling/hold";
import { NO_FILTERS } from "@/modules/selling/query";
import { receiptOf } from "@/modules/selling/receipt";
import { completeSale, voidSale, type CartLine, type Seller, type SellInput, type SellRules } from "@/modules/selling/sell";
import { actor, hasDatabase, reset } from "./helpers";

const person = (id: string, permissions: Permission[] | "admin", maxDiscount = 5): Seller => ({ ...actor({ id, name: id }, permissions), maxDiscount });
const owner = person("owner", "admin");
const cashier = person("cashier", ["pos.access", "discount.apply", "shift.own"]);
const manager = person("manager", ["pos.access", "discount.approve", "price.belowMinimum", "sales.void"]);
const rules: SellRules = { vatMode: "off", vatRate: "0", paymentMethods: ["cash", "bkash"], referenceMethods: ["bkash"] };
const inTx = <T>(work: (tx: Tx) => Promise<T>) => db.$transaction(work, { timeout: 30_000 });

describe.skipIf(!hasDatabase)("selling", () => {
  beforeEach(async () => {
    await reset();
    await seedCatalogue(db);
    await inTx((tx) => openShift(tx, cashier, "2000", null));
  });
  afterAll(() => db.$disconnect());

  /** Derby, black and tan, sizes 41 to 43. Black 42 has one pair, tan 42 has two. */
  async function shop() {
    const chart = await db.sizeChart.findUniqueOrThrow({ where: { nameEn: "Men" }, include: { sizes: true } });
    const [black, tan] = await Promise.all(["BLK", "TAN"].map((code) => db.colour.findUniqueOrThrow({ where: { code } })));
    const formal = await db.category.findFirstOrThrow({ where: { nameEn: "Formal", parent: { nameEn: "Men" } } });
    const size = (label: string) => chart.sizes.find((s) => s.label === label)!.id;
    const data: ArticleData = {
      number: "1042", nameEn: "Classic Derby", nameBn: "ক্লাসিক ডার্বি", gender: "men", brandId: null, categoryId: formal.id, sizeChartId: chart.id,
      materialId: null, soleId: null, occasionId: null, seasonId: null, heelHeight: null, purchasePrice: "1600", mrp: null,
      salePrice: "2890", minPrice: "2600", note: null, active: true,
    };
    const cell = (colourId: string, label: string, now: number) => ({ colourId, sizeId: size(label), was: 0, now });
    const article = await inTx((tx) =>
      createArticle(tx, owner, data, [cell(black.id, "41", 4), cell(black.id, "42", 1), cell(black.id, "43", 0), cell(tan.id, "41", 0), cell(tan.id, "42", 2), cell(tan.id, "43", 0)]),
    );
    const variant = async (code: string, label: string) =>
      (await db.variant.findFirstOrThrow({ where: { size: { label }, articleColour: { articleId: article.id, colour: { code } } } })).id;
    const ids = { b41: await variant("BLK", "41"), b42: await variant("BLK", "42"), b43: await variant("BLK", "43"), t42: await variant("TAN", "42") };
    return { article, data, ids };
  }
  const line = (variantId: string, pairs = 1): CartLine => ({ variantId, pairs, discount: null });
  const bill = (lines: CartLine[], total: number, more: Partial<SellInput> = {}): SellInput => ({
    key: uuid(), lines, discount: null, total: total * 100, customerId: null, salespersonId: null,
    payments: [{ method: "cash", amount: total * 100, reference: null }], cashReceived: null, note: null, ...more,
  });
  const sell = (input: SellInput, who = cashier, approver: Seller | null = null, r = rules) => inTx((tx) => completeSale(tx, who, r, input, approver));
  const pairs = async (variantId: string, status?: "available" | "reserved") =>
    (await db.stockBalance.aggregate({ where: { variantId, ...(status && { status }) }, _sum: { pairs: true } }))._sum.pairs ?? 0;
  async function booksAreRight() {
    const moves = await db.stockMovement.groupBy({ by: ["variantId", "locationId", "status"], _sum: { pairs: true } });
    for (const b of await db.stockBalance.findMany())
      expect(moves.find((m) => m.variantId === b.variantId && m.locationId === b.locationId && m.status === b.status)?._sum.pairs ?? 0).toBe(b.pairs);
  }

  it("sells one pair for cash: stock, price, cost and change are saved", async () => {
    const { ids } = await shop();
    const { sale } = await sell(bill([line(ids.b41)], 2890, { cashReceived: 300000 }));
    expect(sale.number).toMatch(/^PG-R1-\d{6}-0001$/);
    expect(await pairs(ids.b41)).toBe(3);
    const receipt = await receiptOf(db, sale.id);
    expect(receipt).toMatchObject({ total: 289000, received: 300000, change: 11000, pairs: 1, isVoid: false });
    expect(JSON.stringify(receipt)).not.toMatch(/1600|160000|cost/i);
    expect((await db.saleLine.findFirstOrThrow()).unitCost?.toString()).toBe("1600");
    expect((await sell(bill([line(ids.t42)], 2890))).sale.number).toMatch(/-0002$/);
    await booksAreRight();
  });

  it("sells the last pair only once, also when two counters press Pay together", async () => {
    const { ids } = await shop();
    const results = await Promise.allSettled([sell(bill([line(ids.b42)], 2890)), sell(bill([line(ids.b42)], 2890))]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(results.find((r) => r.status === "rejected")?.reason).toMatchObject({ key: "soldOut", detail: { variantId: ids.b42 } });
    expect([await pairs(ids.b42), await db.sale.count()]).toEqual([0, 1]);
  });

  it("does not sell twice when the same bill is sent again", async () => {
    const { ids } = await shop();
    const input = bill([line(ids.b41)], 2890);
    const first = await sell(input);
    const second = await sell(input);
    expect([second.repeated, second.sale.id]).toEqual([true, first.sale.id]);
    expect(await pairs(ids.b41)).toBe(3);
  });

  it("uses the price in the database, never the one on the screen", async () => {
    const { ids, article } = await shop();
    await expect(sell(bill([line(ids.b41)], 100))).rejects.toMatchObject({ key: "priceChanged" });
    await db.article.update({ where: { id: article.id }, data: { salePrice: "2990" } });
    await expect(sell(bill([line(ids.b41)], 2890))).rejects.toMatchObject({ key: "priceChanged" });
    await db.article.update({ where: { id: article.id }, data: { active: false } });
    await expect(sell(bill([line(ids.b41)], 2990))).rejects.toMatchObject({ key: "shoeGone" });
    expect(await db.sale.count()).toBe(0);
  });

  it("asks a manager above the limit and below the minimum price", async () => {
    const { ids } = await shop();
    const discount = (taka: number) => ({ discount: { kind: "amount" as const, value: taka * 100 } });
    await sell(bill([line(ids.b41)], 2750, discount(140)));
    await expect(sell(bill([line(ids.b41)], 2690, discount(200)))).rejects.toMatchObject({ key: "approvalNeeded", detail: { needs: ["discount"] } });
    await expect(sell(bill([line(ids.b41)], 2500, discount(390)))).rejects.toMatchObject({ detail: { needs: ["discount", "belowMinimum"] } });
    const onlyDiscount = person("half", ["discount.approve"]);
    await expect(sell(bill([line(ids.b41)], 2500, discount(390)), cashier, onlyDiscount)).rejects.toMatchObject({ key: "approvalNeeded" });
    const { sale } = await sell(bill([line(ids.b41)], 2500, discount(390)), cashier, manager);
    expect([sale.approvedByName, sale.discount.toString()]).toEqual(["manager", "390"]);
    await expect(sell(bill([line(ids.b41)], 2880, discount(10)), person("new", ["pos.access", "shift.own"]))).rejects.toMatchObject({ key: "approvalNeeded" });
  });

  it("checks split payments and transaction IDs", async () => {
    const { ids } = await shop();
    const split = (cash: number, bkash: number, reference: string | null) =>
      bill([line(ids.b41)], 2890, { payments: [{ method: "cash", amount: cash * 100, reference: null }, { method: "bkash", amount: bkash * 100, reference }] });
    await expect(sell(split(1000, 1000, "TX1"))).rejects.toMatchObject({ key: "paymentWrong" });
    await expect(sell(split(1000, 1890, null))).rejects.toMatchObject({ key: "referenceNeeded" });
    await expect(sell(bill([line(ids.b41)], 2890, { payments: [{ method: "card", amount: 289000, reference: "x" }] }))).rejects.toMatchObject({ key: "paymentWrong" });
    await expect(sell(bill([line(ids.b41)], 2890, { cashReceived: 200000 }))).rejects.toMatchObject({ key: "paymentWrong" });
    await sell(split(1000, 1890, "TX1"));
    expect((await cashOf(db, (await openShiftOf(db))!)).expected).toBe(300000);
  });

  it("adds VAT on top and saves it on the lines", async () => {
    const { ids } = await shop();
    const r = { ...rules, vatMode: "top", vatRate: "7.5" };
    const total = 2890 * 1.075;
    const { sale } = await sell(bill([line(ids.b41)], total), cashier, null, r);
    expect([sale.vat.toString(), sale.total.toString()]).toEqual(["216.75", "3106.75"]);
  });

  it("holds a bill, keeps its pairs for the customer, and frees them after the time", async () => {
    const { ids } = await shop();
    const hold = (minutes: number) => inTx((tx) => holdBill(tx, cashier, rules, minutes, { lines: [line(ids.b42)], discount: null, customerId: null, salespersonId: null, note: null }));
    const held = await hold(30);
    expect([await pairs(ids.b42, "available"), await pairs(ids.b42, "reserved")]).toEqual([0, 1]);
    await expect(sell(bill([line(ids.b42)], 2890))).rejects.toMatchObject({ key: "soldOut" });
    const { cart } = await inTx((tx) => recallBill(tx, held.id));
    expect(cart.lines).toHaveLength(1);
    expect([await pairs(ids.b42, "available"), await pairs(ids.b42, "reserved")]).toEqual([1, 0]);

    const late = await hold(30);
    expect(await inTx(releaseExpired)).toBe(0);
    await db.heldBill.update({ where: { id: late.id }, data: { heldUntil: new Date(Date.now() - 1000) } });
    expect(await inTx(releaseExpired)).toBe(1);
    expect(await pairs(ids.b42, "available")).toBe(1);
    await sell(bill([line(ids.b42)], 2890));
    // Opening the old bill gives nothing back a second time.
    await inTx((tx) => recallBill(tx, late.id));
    expect(await pairs(ids.b42)).toBe(0);
    await booksAreRight();
  });

  it("voids a bill: pairs go back to their racks and the cash no longer counts", async () => {
    const { ids } = await shop();
    const store = await db.location.findFirstOrThrow({ where: { isDefault: true } });
    const rack = await db.location.create({ data: { branchId: store.branchId, code: "Store-R1" } });
    await inTx(async (tx) => {
      const book = await openStock(tx, owner, [ids.b41]);
      book.takeFrom(ids.b41, store.id, "available", 2, { type: "transfer" });
      book.put(ids.b41, rack.id, "display", 2, { type: "transfer" });
      await book.save();
    });
    const before = await db.stockBalance.findMany({ where: { variantId: ids.b41 }, orderBy: [{ locationId: "asc" }, { status: "asc" }] });
    const { sale } = await sell(bill([line(ids.b41, 3)], 8670));
    expect(await pairs(ids.b41)).toBe(1);
    await inTx((tx) => voidSale(tx, manager, sale.id, "Wrong size"));
    expect(await db.stockBalance.findMany({ where: { variantId: ids.b41 }, orderBy: [{ locationId: "asc" }, { status: "asc" }] })).toEqual(before);
    await expect(inTx((tx) => voidSale(tx, manager, sale.id, "Again"))).rejects.toMatchObject({ key: "voided" });
    expect((await cashOf(db, (await openShiftOf(db))!)).expected).toBe(200000);
    await booksAreRight();
  });

  it("counts the drawer, then only the Admin can void one of its bills", async () => {
    const { ids } = await shop();
    const { sale } = await sell(bill([line(ids.b41)], 2890));
    const shift = (await openShiftOf(db))!;
    await db.cashMovement.create({ data: { shiftId: shift.id, direction: "out", amount: "90", reason: "Tea", actorName: "cashier" } });
    await expect(inTx((tx) => closeShift(tx, { id: "other", name: "other", all: false }, {}))).rejects.toMatchObject({ key: "notAllowed" });
    const closed = await inTx((tx) => closeShift(tx, { ...cashier, all: false }, { 1000: 4, 500: 1, 100: 2, 50: 1 }));
    expect([closed.expectedCash?.toString(), closed.countedCash?.toString()]).toEqual(["4800", "4750"]);
    await expect(sell(bill([line(ids.b41)], 2890))).rejects.toMatchObject({ key: "noShift" });
    await expect(inTx((tx) => voidSale(tx, manager, sale.id, "Late"))).rejects.toMatchObject({ key: "shiftClosed" });
    await inTx((tx) => voidSale(tx, owner, sale.id, "Late"));
    expect(await db.shift.findUniqueOrThrow({ where: { id: shift.id } })).toMatchObject({ changedAfter: true, countedCash: closed.countedCash });
  });

  it("opens one drawer at a time", async () => {
    await expect(inTx((tx) => openShift(tx, owner, "0", null))).rejects.toMatchObject({ key: "shiftOpen" });
  });

  it("sells below zero only with the permission, and the next delivery sets the cost again", async () => {
    const { ids } = await shop();
    const ask = [{ ...line(ids.b43), belowZero: true }];
    await expect(sell(bill(ask, 2890))).rejects.toMatchObject({ key: "soldOut" });
    const { sale } = await sell(bill(ask, 2890), owner);
    expect(await pairs(ids.b43)).toBe(-1);
    await inTx((tx) => voidSale(tx, owner, sale.id, "Test"));
    expect(await pairs(ids.b43)).toBe(0);
    await booksAreRight();
  });

  it("finds shoes the way a salesperson asks", async () => {
    const { article, data, ids } = await shop();
    const boot = await inTx((tx) => createArticle(tx, owner, { ...data, number: "2001", nameEn: "Oxford", nameBn: null, salePrice: "3500" }, [{ colourId: "", sizeId: "", was: 0, now: 0 }].slice(1)));
    const names = async (q: string, f = {}) => (await findShoes(db, q, { ...NO_FILTERS, ...f })).map((s) => s.nameEn).sort();
    expect(await names("")).toEqual(["Classic Derby", "Oxford"]);
    expect(await names("1042 42")).toEqual(["Classic Derby"]);
    expect(await names("42")).toEqual(["Classic Derby"]);
    expect(await names("43")).toEqual([]);
    expect(await names("ডার্বি ৪১")).toEqual(["Classic Derby"]);
    const tan = await db.colour.findUniqueOrThrow({ where: { code: "TAN" } });
    expect(await names("", { size: "41", colour: tan.id })).toEqual([]);
    expect(await names("", { size: "42", colour: tan.id })).toEqual(["Classic Derby"]);
    expect(await names("", { min: "3000" })).toEqual(["Oxford"]);

    const black = await findPair(db, { id: ids.b42 });
    expect(black).toMatchObject({ pair: { pairs: 1, size: "42", price: 289000, rack: "Store" } });
    expect(JSON.stringify(black)).not.toMatch(/2600|260000|1600|minPrice|cost/i);
    expect(black!.shoe.colours[1].cells.find((c) => c.size === "42")).toMatchObject({ pairs: 2 });
    const { barcode, sku } = await db.variant.findUniqueOrThrow({ where: { id: ids.b42 } });
    expect((await findPair(db, { code: barcode }))?.pair.variantId).toBe(ids.b42);
    expect((await findPair(db, { code: sku.toLowerCase() }))?.pair.variantId).toBe(ids.b42);
    expect(await findPair(db, { code: "nothing" })).toBeNull();
    expect((await similarShoes(db, boot.id, "42")).map((s) => s.id)).toEqual([article.id]);
  });

  it("keeps a sold size on its shoe, and the bill after the shoe is gone", async () => {
    const { article, data, ids } = await shop();
    const { sale } = await sell(bill([line(ids.b42)], 2890));
    const cells = (await db.variant.findMany({ where: { id: { not: ids.b42 }, articleColour: { colour: { code: "BLK" } } }, include: { balances: true, articleColour: true } })).map((v) => {
      const now = v.balances.reduce((sum, b) => sum + b.pairs, 0);
      return { colourId: v.articleColour.colourId, sizeId: v.sizeId, was: now, now };
    });
    await db.stockBalance.updateMany({ where: { variantId: ids.t42 }, data: { pairs: 0 } });
    await expect(inTx((tx) => updateArticle(tx, owner, article.id, data, cells))).rejects.toMatchObject({ key: "sizeBought" });
    await db.article.delete({ where: { id: article.id } });
    const receipt = await receiptOf(db, sale.id);
    expect([receipt.lines[0].name.en, receipt.lines[0].size, toPoisha(sale.total)]).toEqual(["Classic Derby", "42", 289000]);
  });
});
