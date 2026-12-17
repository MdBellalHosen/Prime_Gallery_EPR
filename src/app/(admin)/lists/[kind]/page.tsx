import { getLocale, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { DataList } from "@/components/data-list/data-list";
import { NoAccess, Page } from "@/components/layout/page";
import { Tabs } from "@/components/layout/tabs";
import type { ListItem } from "@/components/list-item-dialog";
import { Swatch } from "@/components/shoe-art";
import { db } from "@/lib/db";
import { formatNumber } from "@/lib/format";
import { nameOf } from "@/lib/names";
import { pageWindow, readSearch, type ListSearch } from "@/lib/paging";
import { can } from "@/modules/access/permissions";
import { requireActor } from "@/modules/access/session";
import { isAttribute, LISTS, type ListSlug } from "@/modules/catalog/list-kinds";
import { attributeWhere, brandWhere, categoryWhere, colourWhere, sizeChartWhere, sizeRunWhere } from "@/modules/catalog/trash";
import { MANAGE } from "@/modules/system/trash-rules";
import { ListItemButton } from "./list-item-button";

type Named = { id: string; nameEn: string; nameBn: string | null };
type Loaded = {
  total: number;
  page: number;
  pages: number;
  /** Titles of the columns between the name and the number of shoes. */
  extra: string[];
  rows: { item: ListItem; name: ReactNode; label: string; cells: ReactNode[]; shoes?: number }[];
};

export default async function ListPage({ params, searchParams }: { params: Promise<{ kind: string }>; searchParams: ListSearch }) {
  const actor = await requireActor();
  const { kind } = await params;
  if (!Object.hasOwn(LISTS, kind)) notFound();
  const slug = kind as ListSlug;
  const entity = LISTS[slug];
  const tabs = (Object.keys(LISTS) as ListSlug[]).filter((s) => can(actor, MANAGE[LISTS[s]]));
  if (!tabs.includes(slug)) return <NoAccess />;

  const [t, locale, search] = await Promise.all([getTranslations("lists"), getLocale(), readSearch(searchParams)]);
  const shoes = { where: { deletedAt: null } };
  const base = (x: Named): ListItem => ({ id: x.id, nameEn: x.nameEn, nameBn: x.nameBn ?? "" });

  async function load(): Promise<Loaded> {
    const { q } = search;
    if (entity === "category") {
      const where = categoryWhere(q);
      const all = await db.category.findMany({
        where,
        include: { parent: true, _count: { select: { articles: shoes } } },
        orderBy: [{ sort: "asc" }, { nameEn: "asc" }],
      });
      // Each main category is followed by its own sub-categories.
      const shown = new Set(all.map((c) => c.id));
      const roots = all.filter((c) => !c.parentId || !shown.has(c.parentId));
      const tree = roots.flatMap((r) => [r, ...all.filter((c) => c.parentId === r.id)]);
      const window = pageWindow(search.page, tree.length);
      return {
        total: tree.length,
        ...window,
        extra: [t("main"), t("level")],
        rows: tree.slice(window.skip, window.skip + window.take).map((c) => ({
          item: { ...base(c), parentId: c.parentId ?? "", level: c.reorderLevel?.toString() ?? "" },
          label: nameOf(c, locale),
          name: <span className={c.parentId ? "pl-5 font-normal" : ""}>{nameOf(c, locale)}</span>,
          cells: [c.parent ? nameOf(c.parent, locale) : "", c.reorderLevel === null ? "" : formatNumber(c.reorderLevel, locale)],
          shoes: c._count.articles,
        })),
      };
    }
    if (entity === "colour") {
      const where = colourWhere(q);
      const total = await db.colour.count({ where });
      const window = pageWindow(search.page, total);
      const rows = await db.colour.findMany({
        where,
        include: { _count: { select: { articles: { where: { article: { deletedAt: null } } } } } },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        skip: window.skip,
        take: window.take,
      });
      return {
        total,
        ...window,
        extra: [t("code")],
        rows: rows.map((c) => ({
          item: { ...base(c), code: c.code, hex: c.hex },
          label: nameOf(c, locale),
          name: (
            <span className="flex items-center gap-3">
              <Swatch hex={c.hex} />
              {nameOf(c, locale)}
            </span>
          ),
          cells: [c.code],
          shoes: c._count.articles,
        })),
      };
    }
    if (entity === "sizeChart") {
      const where = sizeChartWhere(q);
      const total = await db.sizeChart.count({ where });
      const window = pageWindow(search.page, total);
      const rows = await db.sizeChart.findMany({
        where,
        include: { sizes: { orderBy: { sort: "asc" } }, _count: { select: { articles: shoes } } },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        skip: window.skip,
        take: window.take,
      });
      return {
        total,
        ...window,
        extra: [t("sizeList")],
        rows: rows.map((c) => ({
          item: {
            ...base(c),
            sizes: c.sizes.map((s) => ({ id: s.id, label: s.label, uk: s.uk ?? "", us: s.us ?? "", cm: s.cm ?? "" })),
          },
          label: nameOf(c, locale),
          name: nameOf(c, locale),
          cells: [
            <span key="sizes" className="tabular-nums">
              {c.sizes.map((s) => s.label).join(", ")}
            </span>,
          ],
          shoes: c._count.articles,
        })),
      };
    }
    if (entity === "sizeRun") {
      const where = sizeRunWhere(q);
      const total = await db.sizeRun.count({ where });
      const window = pageWindow(search.page, total);
      const rows = await db.sizeRun.findMany({
        where,
        include: { chart: true, lines: { orderBy: { size: { sort: "asc" } }, include: { size: true } } },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        skip: window.skip,
        take: window.take,
      });
      return {
        total,
        ...window,
        extra: [t("cartonChart"), t("oneCarton"), t("total")],
        rows: rows.map((r) => ({
          item: { ...base(r), chartId: r.chartId, carton: Object.fromEntries(r.lines.map((l) => [l.sizeId, String(l.pairs)])) },
          label: nameOf(r, locale),
          name: nameOf(r, locale),
          cells: [nameOf(r.chart, locale), <CartonText key="carton" lines={r.lines} />, formatNumber(r.lines.reduce((sum, l) => sum + l.pairs, 0), locale)],
        })),
      };
    }
    if (isAttribute(entity)) {
      const where = attributeWhere(entity, q);
      const total = await db.attribute.count({ where });
      const window = pageWindow(search.page, total);
      const rows = await db.attribute.findMany({
        where,
        include: { _count: { select: { asMaterial: shoes, asSole: shoes, asOccasion: shoes, asSeason: shoes } } },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        skip: window.skip,
        take: window.take,
      });
      return {
        total,
        ...window,
        extra: [],
        rows: rows.map((a) => ({
          item: base(a),
          label: nameOf(a, locale),
          name: nameOf(a, locale),
          cells: [],
          shoes: Object.values(a._count).reduce((x, y) => x + y, 0),
        })),
      };
    }
    const where = brandWhere(q);
    const total = await db.brand.count({ where });
    const window = pageWindow(search.page, total);
    const rows = await db.brand.findMany({
      where,
      include: { _count: { select: { articles: shoes } } },
      orderBy: [{ nameEn: "asc" }, { id: "asc" }],
      skip: window.skip,
      take: window.take,
    });
    return {
      total,
      ...window,
      extra: [],
      rows: rows.map((b) => ({ item: base(b), label: nameOf(b, locale), name: nameOf(b, locale), cells: [], shoes: b._count.articles })),
    };
  }

  const list = await load();
  const parents =
    entity === "category"
      ? (await db.category.findMany({ where: { parentId: null, deletedAt: null }, orderBy: { sort: "asc" } })).map((c) => ({
          id: c.id,
          name: nameOf(c, locale),
        }))
      : undefined;

  const charts =
    entity === "sizeRun"
      ? (await db.sizeChart.findMany({ where: { deletedAt: null }, include: { sizes: { orderBy: { sort: "asc" } } }, orderBy: { createdAt: "asc" } })).map(
          (c) => ({ id: c.id, name: nameOf(c, locale), sizes: c.sizes.map((s) => ({ id: s.id, label: s.label })) }),
        )
      : undefined;
  const counted = entity !== "sizeRun";

  return (
    <Page title={t("title")} intro={t("intro")} actions={<ListItemButton entity={entity} parents={parents} charts={charts} />}>
      <Tabs label={t("title")} current={`/lists/${slug}`} items={tabs.map((s) => ({ href: `/lists/${s}`, name: t(s) }))} />
      <DataList
        key={entity}
        entity={entity}
        bulk={can(actor, "bulk.delete")}
        q={search.q}
        total={list.total}
        page={list.page}
        pages={list.pages}
        searchLabel={t("search")}
        emptyText={t("empty")}
        columns={[t("name"), ...list.extra, ...(counted ? [t("shoes")] : [])]}
        rows={list.rows.map((r) => ({
          id: r.item.id,
          name: r.label,
          cells: [r.name, ...r.cells, ...(counted ? [formatNumber(r.shoes ?? 0, locale)] : [])],
          action: <ListItemButton entity={entity} parents={parents} charts={charts} item={r.item} name={r.label} />,
        }))}
      />
    </Page>
  );
}

/** 39×1, 40×2. Sizes and the pairs in a carton are read together, so both use English digits. */
function CartonText({ lines }: { lines: { pairs: number; size: { label: string } }[] }) {
  return <span className="tabular-nums">{lines.map((l) => `${l.size.label}×${l.pairs}`).join(", ")}</span>;
}
