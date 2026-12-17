import writeExcel from "write-excel-file/node";
import { db } from "@/lib/db";
import { TIME_ZONE } from "@/lib/format";
import { can } from "@/modules/access/permissions";
import { getActor } from "@/modules/access/session";
import { COLUMNS, type ColumnKey } from "@/modules/catalog/import-sheet";
import { articleWhere } from "@/modules/catalog/trash";

/** The same columns as the import. `?template=1` gives an empty file with one example. */
export async function GET(request: Request) {
  const actor = await getActor();
  if (!actor) return new Response(null, { status: 401 });
  if (!can(actor, "products.manage")) return new Response(null, { status: 403 });
  const { searchParams } = new URL(request.url);
  const keys = (Object.keys(COLUMNS) as ColumnKey[]).filter((k) => k !== "purchasePrice" || can(actor, "cost.view"));
  const template = searchParams.has("template");
  const rows = template ? [EXAMPLE] : await shoes((searchParams.get("q") ?? "").trim().slice(0, 200));

  const sheet = [
    keys.map((k) => ({ value: COLUMNS[k], fontWeight: "bold" as const })),
    // Everything is text, so Excel keeps 2000000001 and never runs a name as a formula.
    ...rows.map((row) => keys.map((k) => ({ type: String, value: row[k] ?? "" }))),
  ];
  const file = await writeExcel(sheet, {
    sheet: "Shoes",
    columns: keys.map((k) => ({ width: k === "nameEn" || k === "nameBn" || k === "sku" ? 26 : 15 })),
    stickyRowsCount: 1,
  }).toBuffer();
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE }).format(new Date());
  const name = template ? "shoes-template.xlsx" : `shoes-${day}.xlsx`;
  return new Response(new Uint8Array(file), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "no-store",
    },
  });
}

type SheetRow = Partial<Record<ColumnKey, string>>;

const EXAMPLE: SheetRow = {
  nameEn: "Classic Derby",
  nameBn: "ক্লাসিক ডার্বি",
  gender: "men",
  category: "Men > Formal",
  sizeChart: "Men",
  material: "Leather",
  salePrice: "2890",
  colour: "Black",
  size: "42",
  pairs: "2",
};

async function shoes(q: string): Promise<SheetRow[]> {
  const articles = await db.article.findMany({
    where: articleWhere(q),
    orderBy: { number: "asc" },
    include: {
      brand: true,
      category: { include: { parent: true } },
      sizeChart: true,
      material: true,
      sole: true,
      occasion: true,
      season: true,
      colours: {
        orderBy: { sort: "asc" },
        include: { colour: true, variants: { orderBy: { size: { sort: "asc" } }, include: { size: true, balances: true } } },
      },
    },
  });
  return articles.flatMap((a) =>
    a.colours.flatMap((c) =>
      c.variants.map((v) => ({
        number: a.number,
        nameEn: a.nameEn,
        nameBn: a.nameBn ?? "",
        gender: a.gender,
        category: a.category ? [a.category.parent?.nameEn, a.category.nameEn].filter(Boolean).join(" > ") : "",
        brand: a.brand?.nameEn ?? "",
        sizeChart: a.sizeChart.nameEn,
        material: a.material?.nameEn ?? "",
        sole: a.sole?.nameEn ?? "",
        occasion: a.occasion?.nameEn ?? "",
        season: a.season?.nameEn ?? "",
        salePrice: a.salePrice.toString(),
        mrp: a.mrp?.toString() ?? "",
        minPrice: a.minPrice?.toString() ?? "",
        purchasePrice: a.purchasePrice?.toString() ?? "",
        colour: c.colour.nameEn,
        size: v.size.label,
        pairs: String(v.balances.reduce((sum, b) => sum + b.pairs, 0)),
        sku: v.sku,
        barcode: v.barcode,
      })),
    ),
  );
}
