import { toLatinDigits } from "@/lib/format";
import { parseMoney, parsePairs } from "@/lib/money";
import { GENDERS, type Gender } from "./list-kinds";

/** Column titles of the Excel file. Export writes them, import reads them, in any order. */
export const COLUMNS = {
  number: "Article no",
  nameEn: "Name",
  nameBn: "Name in Bangla",
  gender: "Group",
  category: "Category",
  brand: "Brand",
  sizeChart: "Size chart",
  material: "Material",
  sole: "Sole",
  occasion: "Occasion",
  season: "Season",
  salePrice: "Sale price",
  mrp: "MRP",
  minPrice: "Minimum price",
  purchasePrice: "Purchase price",
  colour: "Colour",
  size: "Size",
  pairs: "Pairs",
  sku: "SKU",
  barcode: "Barcode",
} as const;

export type ColumnKey = keyof typeof COLUMNS;
export const REQUIRED_COLUMNS: ColumnKey[] = ["nameEn", "gender", "sizeChart", "salePrice", "colour", "size"];

export type SheetErrorKey =
  | "required"
  | "unknown"
  | "moneyInvalid"
  | "pairsInvalid"
  | "numberInvalid"
  | "rowTwice"
  | "alreadyUsed"
  | "inTrash"
  | "minPriceHigh"
  | "mrpLow"
  | "skuInvalid"
  | "barcodeInvalid";
export type SheetError = { row: number; column: ColumnKey; key: SheetErrorKey; value: string };

type Named = { id: string; nameEn: string; nameBn: string | null };

/** What the shop already has. Names match in English or Bangla, without regard to capitals. */
export type Lookups = {
  categories: (Named & { parent: Named | null })[];
  brands: Named[];
  colours: (Named & { code: string })[];
  charts: (Named & { sizes: { id: string; label: string }[] })[];
  attributes: (Named & { kind: "material" | "sole" | "occasion" | "season" })[];
  numbers: Map<string, boolean>;
  skus: Set<string>;
  barcodes: Set<string>;
};

export type SheetVariant = { colourId: string; sizeId: string; pairs: number; sku: string | null; barcode: string | null };
export type SheetArticle = {
  number: string | null;
  nameEn: string;
  nameBn: string | null;
  gender: Gender;
  categoryId: string | null;
  /** A name that is not in the list yet. It is added with the import. */
  brand: { id: string } | { name: string } | null;
  sizeChartId: string;
  materialId: string | null;
  soleId: string | null;
  occasionId: string | null;
  seasonId: string | null;
  salePrice: string;
  mrp: string | null;
  minPrice: string | null;
  purchasePrice: string | null;
  variants: SheetVariant[];
};

const tidy = (value: unknown) => (value === null || value === undefined ? "" : String(value).trim());
const fold = (value: string) => value.toLowerCase().replace(/\s+/g, " ").trim();
const find = <T extends Named>(list: T[], name: string) =>
  list.find((x) => fold(x.nameEn) === fold(name) || (x.nameBn && fold(x.nameBn) === fold(name)));

/** Reads the first row as titles. Returns the columns that are missing. */
export function readHeader(row: unknown[]) {
  const titles = row.map((cell) => fold(tidy(cell)));
  const index = new Map<ColumnKey, number>();
  for (const [key, title] of Object.entries(COLUMNS) as [ColumnKey, string][]) {
    const at = titles.indexOf(fold(title));
    if (at >= 0) index.set(key, at);
  }
  return { index, missing: REQUIRED_COLUMNS.filter((key) => !index.has(key)) };
}

/**
 * One row is one size of one colour. Rows with the same article number are one shoe;
 * without a number, rows with the same name are. The shoe's own details come from its first row.
 */
export function readSheet(rows: unknown[][], lookups: Lookups) {
  const errors: SheetError[] = [];
  const articles = new Map<string, SheetArticle>();
  const seen = new Set<string>();
  const { index } = readHeader(rows[0] ?? []);
  const skus = new Set<string>();
  const barcodes = new Set<string>();

  for (const [i, cells] of rows.entries()) {
    if (!i || cells.every((c) => !tidy(c))) continue;
    const row = i + 1;
    const text = (key: ColumnKey) => (index.has(key) ? tidy(cells[index.get(key)!]) : "");
    const report = (column: ColumnKey, key: SheetErrorKey) => {
      errors.push({ row, column, key, value: text(column) });
      return null;
    };
    const money = (column: ColumnKey) => {
      if (!text(column)) return null;
      return parseMoney(text(column)) ?? report(column, "moneyInvalid");
    };
    const pick = <T extends Named>(column: ColumnKey, list: T[]) =>
      text(column) ? (find(list, text(column)) ?? report(column, "unknown")) : null;

    const number = toLatinDigits(text("number")).toUpperCase() || null;
    const name = text("nameEn");
    if (!number && !name) {
      report("nameEn", "required");
      continue;
    }
    const groupKey = number ? `#${number}` : fold(name);
    let article = articles.get(groupKey);

    if (!article) {
      if (!name) report("nameEn", "required");
      if (number && !/^[A-Z0-9][A-Z0-9-]{0,28}[A-Z0-9]$/.test(number)) report("number", "numberInvalid");
      if (number && lookups.numbers.has(number)) report("number", lookups.numbers.get(number) ? "inTrash" : "alreadyUsed");
      const gender = GENDERS.find((g) => g === fold(text("gender")));
      if (!gender) report("gender", text("gender") ? "unknown" : "required");
      const chart = pick("sizeChart", lookups.charts);
      if (!text("sizeChart")) report("sizeChart", "required");
      const salePrice = money("salePrice");
      if (!text("salePrice") || (salePrice && !Number(salePrice))) report("salePrice", "required");
      const mrp = money("mrp");
      const minPrice = money("minPrice");
      // Compared as poisha, so there is no rounding.
      const poisha = (value: string) => Math.round(Number(value) * 100);
      if (salePrice && minPrice && poisha(minPrice) > poisha(salePrice)) report("minPrice", "minPriceHigh");
      if (salePrice && mrp && poisha(mrp) < poisha(salePrice)) report("mrp", "mrpLow");
      const attribute = (kind: "material" | "sole" | "occasion" | "season") =>
        pick(
          kind,
          lookups.attributes.filter((a) => a.kind === kind),
        )?.id ?? null;
      const brand = text("brand") ? (find(lookups.brands, text("brand")) ?? { name: text("brand").slice(0, 60) }) : null;
      article = {
        number,
        nameEn: name.slice(0, 120),
        nameBn: text("nameBn").slice(0, 120) || null,
        gender: gender ?? "unisex",
        categoryId: findCategory(text("category"), gender, lookups)?.id ?? (text("category") ? report("category", "unknown") : null),
        brand: brand && ("id" in brand ? { id: brand.id } : brand),
        sizeChartId: chart?.id ?? "",
        materialId: attribute("material"),
        soleId: attribute("sole"),
        occasionId: attribute("occasion"),
        seasonId: attribute("season"),
        salePrice: salePrice ?? "0",
        mrp,
        minPrice,
        purchasePrice: money("purchasePrice"),
        variants: [],
      };
      articles.set(groupKey, article);
    }

    const chart = lookups.charts.find((c) => c.id === article.sizeChartId);
    const colour =
      find(lookups.colours, text("colour")) ?? lookups.colours.find((c) => fold(c.code) === fold(text("colour"))) ?? null;
    if (!colour) report("colour", text("colour") ? "unknown" : "required");
    const label = toLatinDigits(text("size"));
    const size = chart?.sizes.find((s) => fold(s.label) === fold(label));
    // Without a known chart every size would be wrong; the chart is already reported.
    if (!label) report("size", "required");
    else if (chart && !size) report("size", "unknown");
    const pairs = parsePairs(text("pairs"));
    if (pairs === null) report("pairs", "pairsInvalid");
    const sku = text("sku").toUpperCase() || null;
    const barcode = toLatinDigits(text("barcode")) || null;
    if (sku && !/^[A-Z0-9][A-Z0-9.-]{0,59}$/.test(sku)) report("sku", "skuInvalid");
    else if (sku && (skus.has(sku) || lookups.skus.has(sku))) report("sku", "alreadyUsed");
    if (barcode && !/^[\x21-\x7e]{4,40}$/.test(barcode)) report("barcode", "barcodeInvalid");
    else if (barcode && (barcodes.has(barcode) || lookups.barcodes.has(barcode))) report("barcode", "alreadyUsed");
    if (sku) skus.add(sku);
    if (barcode) barcodes.add(barcode);
    if (!colour || !size) continue;
    const box = `${groupKey}|${colour.id}|${size.id}`;
    if (seen.has(box)) report("size", "rowTwice");
    seen.add(box);
    article.variants.push({ colourId: colour.id, sizeId: size.id, pairs: pairs ?? 0, sku, barcode });
  }

  return { errors, articles: [...articles.values()] };
}

/** "Men > Formal", or just "Formal". "Sandal" exists for men, women and kids, so the group decides. */
function findCategory(text: string, gender: Gender | undefined, { categories }: Lookups) {
  if (!text) return null;
  const parts = text.split(/[>›/]/).map((p) => p.trim());
  const [parentName, name] = parts.length > 1 ? [parts[0], parts[1]] : [null, parts[0]];
  const matches = categories.filter((c) => find([c], name) && (!parentName || (c.parent && find([c.parent], parentName))));
  if (matches.length < 2) return matches[0] ?? null;
  const main = { men: "men", women: "women", boys: "kids", girls: "kids", kids: "kids", unisex: "men" }[gender ?? "unisex"];
  return matches.find((c) => c.parent && fold(c.parent.nameEn) === main) ?? matches[0];
}
