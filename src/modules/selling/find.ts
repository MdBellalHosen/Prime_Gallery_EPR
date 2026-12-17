import type { Prisma } from "@/generated/prisma/client";
import type { Tx } from "@/lib/db";
import { toLatinDigits } from "@/lib/format";
import { toPoisha } from "@/lib/poisha";
import { shapeFor, type ShoeShape } from "@/components/shoe-art";
import type { Gender } from "@/modules/catalog/list-kinds";
import { articleWhere } from "@/modules/catalog/trash";
import { SELLABLE } from "@/modules/inventory/stock";
import { readQuery, type Filters } from "./query";

type Name = { nameEn: string; nameBn: string | null };
export type PosCell = { variantId: string; size: string; sort: number; pairs: number; rack: string | null; displayOnly: boolean; price: number };
export type PosColour = Name & { id: string; hex: string; photo: string | null; cells: PosCell[] };
/** A shoe at the counter. It never holds cost or minimum price. Prices are in poisha. */
export type PosShoe = Name & { id: string; number: string; shape: ShoeShape; price: number; categoryId: string | null; colours: PosColour[] };
/** One size with everything the bill shows. */
export type PosPair = Name & {
  variantId: string;
  articleId: string;
  number: string;
  colourEn: string;
  colourBn: string | null;
  hex: string;
  photo: string | null;
  shape: ShoeShape;
  size: string;
  price: number;
  pairs: number;
  rack: string | null;
  displayOnly: boolean;
};

const include = {
  category: true,
  colours: {
    orderBy: { sort: "asc" },
    include: {
      colour: true,
      images: { orderBy: { sort: "asc" }, take: 1 },
      variants: {
        orderBy: { size: { sort: "asc" } },
        include: { size: true, balances: { where: { pairs: { not: 0 }, status: { in: SELLABLE } }, include: { location: true } } },
      },
    },
  },
} satisfies Prisma.ArticleInclude;
type Loaded = Prisma.ArticleGetPayload<{ include: typeof include }>;

const forSale = { deletedAt: null, active: true } satisfies Prisma.ArticleWhereInput;
const inStock = (size: string): Prisma.VariantWhereInput => ({
  size: { label: { equals: size, mode: "insensitive" } },
  balances: { some: { pairs: { gt: 0 }, status: { in: SELLABLE } } },
});

function shoeOf(a: Loaded): PosShoe {
  return {
    id: a.id,
    number: a.number,
    nameEn: a.nameEn,
    nameBn: a.nameBn,
    shape: shapeFor(a.category?.nameEn),
    price: toPoisha(a.salePrice),
    categoryId: a.categoryId,
    colours: a.colours.map((c) => ({
      id: c.id,
      nameEn: c.colour.nameEn,
      nameBn: c.colour.nameBn,
      hex: c.colour.hex,
      photo: c.images[0]?.key ?? null,
      cells: c.variants.map((v) => {
        const boxes = v.balances.filter((b) => b.status === "available").sort((x, y) => y.pairs - x.pairs);
        return {
          variantId: v.id,
          size: v.size.label,
          sort: v.size.sort,
          pairs: v.balances.reduce((sum, b) => sum + b.pairs, 0),
          rack: (boxes[0] ?? v.balances[0])?.location.code ?? null,
          displayOnly: v.balances.length > 0 && !boxes.length,
          price: toPoisha(v.salePrice ?? a.salePrice),
        };
      }),
    })),
  };
}

function where(q: string, f: Filters): Prisma.ArticleWhereInput {
  const { text, rest, size } = readQuery(q);
  const sized = (label: string): Prisma.ArticleWhereInput => ({ colours: { some: { variants: { some: inStock(label) } } } });
  const searched: Prisma.ArticleWhereInput = !size
    ? articleWhere(text)
    : rest
      ? { OR: [{ AND: [articleWhere(rest), sized(size)] }, articleWhere(text)] }
      : sized(size);
  const price = (value: string) => (/^\d{1,7}$/.test(toLatinDigits(value).trim()) ? toLatinDigits(value).trim() : undefined);
  return {
    AND: [
      forSale,
      searched,
      f.category ? { OR: [{ categoryId: f.category }, { category: { parentId: f.category } }] } : {},
      f.brand ? { brandId: f.brand } : {},
      f.gender ? { gender: f.gender as Gender } : {},
      { salePrice: { gte: price(f.min), lte: price(f.max) } },
      // Size and colour together mean this size in this colour.
      f.size || f.colour
        ? { colours: { some: { ...(f.colour && { colourId: f.colour }), ...(f.size && { variants: { some: inStock(f.size) } }) } } }
        : {},
    ],
  };
}

const PER_PAGE = 24;

export async function findShoes(db: Pick<Tx, "article">, q: string, filters: Filters): Promise<PosShoe[]> {
  const rows = await db.article.findMany({ where: where(q, filters), orderBy: [{ createdAt: "desc" }, { id: "asc" }], take: PER_PAGE, include });
  return rows.map(shoeOf);
}

export async function loadShoe(db: Pick<Tx, "article">, id: string) {
  const row = await db.article.findFirst({ where: { id, ...forSale }, include });
  return row && shoeOf(row);
}

/** Other shoes of the same kind that have this size (PRD POS-05). */
export async function similarShoes(db: Pick<Tx, "article">, articleId: string, size: string): Promise<PosShoe[]> {
  const article = await db.article.findUnique({ where: { id: articleId } });
  if (!article) return [];
  const rows = await db.article.findMany({
    where: {
      ...forSale,
      id: { not: articleId },
      ...(article.categoryId ? { categoryId: article.categoryId } : { gender: article.gender }),
      colours: { some: { variants: { some: inStock(size) } } },
    },
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    take: 4,
    include,
  });
  return rows.map(shoeOf);
}

/** One size by its id, or by a scanned barcode or SKU. */
export async function findPair(db: Pick<Tx, "variant" | "article">, find: { id: string } | { code: string }): Promise<{ pair: PosPair; shoe: PosShoe } | null> {
  const code = "code" in find ? toLatinDigits(find.code).trim() : "";
  if ("code" in find && !code) return null;
  const variant = await db.variant.findFirst({
    where: {
      ...("id" in find ? { id: find.id } : { OR: [{ barcode: code }, { sku: { equals: code, mode: "insensitive" } }] }),
      articleColour: { article: forSale },
    },
    include: { articleColour: true },
  });
  const shoe = variant && (await loadShoe(db, variant.articleColour.articleId));
  if (!shoe) return null;
  for (const c of shoe.colours)
    for (const cell of c.cells)
      if (cell.variantId === variant.id)
        return {
          shoe,
          pair: {
            variantId: cell.variantId,
            articleId: shoe.id,
            number: shoe.number,
            nameEn: shoe.nameEn,
            nameBn: shoe.nameBn,
            colourEn: c.nameEn,
            colourBn: c.nameBn,
            hex: c.hex,
            photo: c.photo,
            shape: shoe.shape,
            size: cell.size,
            price: cell.price,
            pairs: cell.pairs,
            rack: cell.rack,
            displayOnly: cell.displayOnly,
          },
        };
  return null;
}
