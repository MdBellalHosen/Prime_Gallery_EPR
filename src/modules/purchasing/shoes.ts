import "server-only";
import { getLocale } from "next-intl/server";
import { shapeFor, type ShoeShape } from "@/components/shoe-art";
import { db } from "@/lib/db";
import { nameOf } from "@/lib/names";
import { articleWhere } from "@/modules/catalog/trash";

/** One shoe in the purchase form. Costs are included, so only send this to people with cost access. */
export type OrderShoe = {
  id: string;
  number: string;
  name: string;
  photo: string | null;
  shape: ShoeShape;
  chartId: string;
  colours: { id: string; name: string; hex: string }[];
  sizes: { id: string; label: string }[];
  /** Pairs now in the shop, by `colourId|sizeId`. */
  stock: Record<string, number>;
  /** What was paid for it last time, or the purchase price on the shoe. */
  lastCost: string;
};

export async function loadShoes(find: { q: string } | { ids: string[] }): Promise<OrderShoe[]> {
  const locale = await getLocale();
  const articles = await db.article.findMany({
    where: "ids" in find ? { id: { in: find.ids } } : articleWhere(find.q),
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    ...("q" in find && { take: 8 }),
    include: {
      category: true,
      sizeChart: { include: { sizes: { orderBy: { sort: "asc" } } } },
      colours: {
        orderBy: { sort: "asc" },
        include: {
          colour: true,
          images: { orderBy: { sort: "asc" }, take: 1 },
          variants: { include: { balances: true } },
        },
      },
    },
  });
  return Promise.all(
    articles.map(async (a) => {
      const variants = a.colours.flatMap((c) => c.variants.map((v) => ({ ...v, colourId: c.colourId })));
      const last = await db.purchaseLine.findFirst({
        where: { variantId: { in: variants.map((v) => v.id) }, purchase: { deletedAt: null } },
        orderBy: [{ purchase: { date: "desc" } }, { purchase: { createdAt: "desc" } }],
      });
      return {
        id: a.id,
        number: a.number,
        name: nameOf(a, locale),
        photo: a.colours.flatMap((c) => c.images)[0]?.key ?? null,
        shape: shapeFor(a.category?.nameEn),
        chartId: a.sizeChartId,
        colours: a.colours.map((c) => ({ id: c.colourId, name: nameOf(c.colour, locale), hex: c.colour.hex })),
        sizes: a.sizeChart.sizes.map((s) => ({ id: s.id, label: s.label })),
        stock: Object.fromEntries(variants.map((v) => [`${v.colourId}|${v.sizeId}`, v.balances.reduce((sum, b) => sum + b.pairs, 0)])),
        lastCost: (last?.unitCost ?? a.purchasePrice)?.toString() ?? "",
      };
    }),
  );
}
