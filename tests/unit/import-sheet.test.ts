import { describe, expect, it } from "vitest";
import { COLUMNS, readHeader, readSheet, type ColumnKey, type Lookups } from "@/modules/catalog/import-sheet";

const men = { id: "men", nameEn: "Men", nameBn: "পুরুষ" };
const women = { id: "women", nameEn: "Women", nameBn: "মহিলা" };
const lookups: Lookups = {
  categories: [
    { ...men, parent: null },
    { id: "m-sandal", nameEn: "Sandal", nameBn: "স্যান্ডেল", parent: men },
    { id: "w-sandal", nameEn: "Sandal", nameBn: "স্যান্ডেল", parent: women },
  ],
  brands: [{ id: "apex", nameEn: "Apex", nameBn: "এপেক্স" }],
  colours: [{ id: "blk", nameEn: "Black", nameBn: "কালো", code: "BLK" }],
  charts: [{ id: "chart", nameEn: "Men", nameBn: null, sizes: ["41", "42"].map((label) => ({ id: `s${label}`, label })) }],
  attributes: [],
  numbers: new Map([
    ["PG-M-1", false],
    ["PG-M-2", true],
  ]),
  skus: new Set(),
  barcodes: new Set(["880123"]),
};

const good = { nameEn: "Derby", gender: "men", sizeChart: "Men", salePrice: "2890", colour: "Black", size: "42", pairs: "2" };
const columns = Object.keys(COLUMNS) as ColumnKey[];
const sheet = (...rows: Partial<Record<ColumnKey, unknown>>[]) => [
  columns.map((c) => COLUMNS[c]),
  ...rows.map((r) => columns.map((c) => r[c] ?? null)),
];
const problems = (...rows: Partial<Record<ColumnKey, unknown>>[]) =>
  readSheet(sheet(...rows), lookups).errors.map((e) => `${e.row} ${e.column} ${e.key}`);

describe("import", () => {
  it("makes one shoe from rows with the same name", () => {
    const { articles, errors } = readSheet(
      sheet(good, { ...good, size: 41, pairs: "৩", colour: "কালো" }, { ...good, nameEn: "Loafer", brand: "এপেক্স" }),
      lookups,
    );
    expect(errors).toEqual([]);
    expect(articles.map((a) => [a.nameEn, a.variants.length])).toEqual([
      ["Derby", 2],
      ["Loafer", 1],
    ]);
    expect(articles[0].variants[1]).toMatchObject({ sizeId: "s41", pairs: 3 });
    expect(articles[1].brand).toEqual({ id: "apex" });
  });

  it("picks the sandal of the right group", () => {
    const pick = (gender: string, category: string) => readSheet(sheet({ ...good, gender, category }), lookups).articles[0].categoryId;
    expect(pick("men", "Sandal")).toBe("m-sandal");
    expect(pick("women", "Sandal")).toBe("w-sandal");
    expect(pick("men", "Women > Sandal")).toBe("w-sandal");
  });

  it("keeps a new brand for later", () => {
    expect(readSheet(sheet({ ...good, brand: "Lotto" }), lookups).articles[0].brand).toEqual({ name: "Lotto" });
  });

  it("names every mistake with its row", () => {
    expect(problems({ ...good, salePrice: "abc" }, { ...good, colour: "Blak" }, { ...good, size: "60" }, { ...good, pairs: "1.5" })).toEqual([
      "2 salePrice moneyInvalid",
      "3 colour unknown",
      "4 size unknown",
      "5 pairs pairsInvalid",
      "5 size rowTwice",
    ]);
    expect(problems({ ...good, number: "pg-m-1" }, { ...good, number: "PG-M-2" })).toEqual(["2 number alreadyUsed", "3 number inTrash"]);
    expect(problems({ ...good, minPrice: "3000", mrp: "2000" })).toEqual(["2 minPrice minPriceHigh", "2 mrp mrpLow"]);
    expect(problems({ ...good, barcode: "880123" })).toEqual(["2 barcode alreadyUsed"]);
    expect(problems({ ...good, nameEn: "" })).toEqual(["2 nameEn required"]);
  });

  it("ignores empty rows and the order of the columns", () => {
    const rows = [["Size", "Name", "Colour", "Group", "Size chart", "Sale price"], ["42", "Derby", "black", "Men", "men", 2890], [null, "", null]];
    expect(readHeader(rows[0]).missing).toEqual([]);
    expect(readSheet(rows, lookups)).toMatchObject({ errors: [], articles: [{ nameEn: "Derby", salePrice: "2890" }] });
  });

  it("says which columns are missing", () => {
    expect(readHeader(["Name", "Colour"]).missing).toEqual(["gender", "sizeChart", "salePrice", "size"]);
  });
});
