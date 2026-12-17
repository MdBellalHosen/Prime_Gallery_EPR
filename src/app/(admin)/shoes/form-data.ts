import { getLocale } from "next-intl/server";
import { db } from "@/lib/db";
import { nameOf } from "@/lib/names";
import { can } from "@/modules/access/permissions";
import type { Actor } from "@/modules/access/session";
import type { FormLists } from "./shoe-form";

/** The choices of the shoe form. `keep` are ids this shoe already uses, shown even when they are in Trash. */
export async function formLists(actor: Actor, keep: { colours: string[]; chart: string } = { colours: [], chart: "" }): Promise<FormLists> {
  const locale = await getLocale();
  const live = { deletedAt: null };
  const [categories, brands, colours, charts, attributes] = await Promise.all([
    db.category.findMany({ where: live, orderBy: [{ sort: "asc" }, { nameEn: "asc" }] }),
    db.brand.findMany({ where: live, orderBy: { nameEn: "asc" } }),
    db.colour.findMany({ where: { OR: [live, { id: { in: keep.colours } }] }, orderBy: { createdAt: "asc" } }),
    db.sizeChart.findMany({
      where: { OR: [live, { id: keep.chart }] },
      include: { sizes: { orderBy: { sort: "asc" } } },
      orderBy: { createdAt: "asc" },
    }),
    db.attribute.findMany({ where: live, orderBy: { createdAt: "asc" } }),
  ]);
  const option = (x: { id: string; nameEn: string; nameBn: string | null }) => ({ id: x.id, name: nameOf(x, locale) });
  const ids = new Set(categories.map((c) => c.id));
  const of = (kind: string) => attributes.filter((a) => a.kind === kind).map(option);
  return {
    categories: categories
      .filter((c) => !c.parentId || !ids.has(c.parentId))
      .map((c) => ({ ...option(c), children: categories.filter((x) => x.parentId === c.id).map(option) })),
    brands: brands.map(option),
    colours: colours.map((c) => ({ ...option(c), hex: c.hex })),
    charts: charts.map((c) => ({ ...option(c), nameEn: c.nameEn, sizes: c.sizes.map((s) => ({ id: s.id, label: s.label })) })),
    material: of("material"),
    sole: of("sole"),
    occasion: of("occasion"),
    season: of("season"),
    seesCost: can(actor, "cost.view"),
    editsStock: can(actor, "inventory.manage"),
  };
}
