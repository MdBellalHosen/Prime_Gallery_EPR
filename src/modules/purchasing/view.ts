import "server-only";
import { getLocale } from "next-intl/server";
import { shapeFor, type ShoeShape } from "@/components/shoe-art";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { nameOf } from "@/lib/names";

export type ViewLine = {
  id: string;
  variantId: string | null;
  pairs: number;
  received: number;
  returned: number;
  unitCost: Prisma.Decimal;
  landedCost: Prisma.Decimal | null;
};
/** The lines of one shoe, ready for a colour × size table. `boxes` is by `colourId|sizeId`. */
export type ViewShoe = {
  key: string;
  articleId: string | null;
  name: string;
  nameEn: string;
  number: string;
  photo: string | null;
  shape: ShoeShape;
  colours: { id: string; name: string; hex: string }[];
  sizes: { id: string; label: string }[];
  boxes: Record<string, ViewLine>;
};

/** One purchase with everything its screens need. Money is included: hide it without cost access. */
export async function loadPurchase(id: string) {
  const locale = await getLocale();
  const purchase = await db.purchase.findUnique({
    where: { id, deletedAt: null },
    include: {
      supplier: true,
      receipts: { orderBy: { at: "desc" }, include: { lines: true } },
      payments: { where: { deletedAt: null }, orderBy: { date: "desc" } },
      returns: { where: { deletedAt: null }, orderBy: { createdAt: "desc" }, include: { lines: true } },
      lines: {
        orderBy: { sort: "asc" },
        include: {
          variant: {
            include: {
              size: true,
              articleColour: {
                include: { colour: true, images: { orderBy: { sort: "asc" }, take: 1 }, article: { include: { category: true } } },
              },
            },
          },
        },
      },
    },
  });
  if (!purchase) return null;
  const arrived = purchase.receipts.filter((r) => !r.undoneAt).flatMap((r) => r.lines);
  const back = purchase.returns.flatMap((r) => r.lines);
  const sum = (rows: { purchaseLineId: string; pairs: number }[], lineId: string) =>
    rows.reduce((total, r) => total + (r.purchaseLineId === lineId ? r.pairs : 0), 0);

  const shoes = new Map<string, ViewShoe & { order: Map<string, number> }>();
  for (const line of purchase.lines) {
    const link = line.variant?.articleColour;
    // A shoe that was deleted for good is shown with the names saved in the purchase.
    const key = link?.articleId ?? line.articleNumber;
    const colourId = link?.colourId ?? line.colourName;
    const sizeId = line.variant?.sizeId ?? line.sizeLabel;
    let shoe = shoes.get(key);
    if (!shoe) {
      shoe = {
        key,
        articleId: link?.articleId ?? null,
        name: link ? nameOf(link.article, locale) : line.articleName,
        nameEn: link?.article.nameEn ?? line.articleName,
        number: link?.article.number ?? line.articleNumber,
        photo: null,
        shape: shapeFor(link?.article.category?.nameEn),
        colours: [],
        sizes: [],
        boxes: {},
        order: new Map(),
      };
      shoes.set(key, shoe);
    }
    shoe.photo ??= link?.images[0]?.key ?? null;
    if (!shoe.colours.some((c) => c.id === colourId))
      shoe.colours.push({ id: colourId, name: link ? nameOf(link.colour, locale) : line.colourName, hex: link?.colour.hex ?? "#8a919e" });
    if (!shoe.order.has(sizeId)) {
      shoe.order.set(sizeId, line.variant?.size.sort ?? line.sort);
      shoe.sizes.push({ id: sizeId, label: line.variant?.size.label ?? line.sizeLabel });
    }
    shoe.boxes[`${colourId}|${sizeId}`] = {
      id: line.id,
      variantId: line.variantId,
      pairs: line.pairs,
      received: sum(arrived, line.id),
      returned: sum(back, line.id),
      unitCost: line.unitCost,
      landedCost: arrived.find((r) => r.purchaseLineId === line.id)?.landedCost ?? null,
    };
  }
  return {
    ...purchase,
    shoes: [...shoes.values()].map(({ order, ...shoe }): ViewShoe => ({
      ...shoe,
      sizes: shoe.sizes.sort((a, b) => order.get(a.id)! - order.get(b.id)!),
    })),
  };
}

/** Racks to choose from, the default one first. */
export async function loadRacks() {
  const racks = await db.location.findMany({ where: { deletedAt: null } });
  return racks
    .sort((a, b) => Number(b.isDefault) - Number(a.isDefault) || a.code.localeCompare(b.code, "en", { numeric: true }))
    .map((r) => ({ id: r.id, code: r.code }));
}
