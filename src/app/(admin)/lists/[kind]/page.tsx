import { getLocale, getTranslations } from "next-intl/server";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { DataList } from "@/components/data-list/data-list";
import { NoAccess, Page } from "@/components/layout/page";
import type { ListItem } from "@/components/list-item-dialog";
import { Swatch } from "@/components/shoe-art";
import { db } from "@/lib/db";
import { formatNumber } from "@/lib/format";
import { nameOf } from "@/lib/names";
import { pageWindow, readSearch, type ListSearch } from "@/lib/paging";
import { cn } from "@/lib/utils";
import { can } from "@/modules/access/permissions";
import { requireActor } from "@/modules/access/session";
import { isAttribute, LISTS, type ListSlug } from "@/modules/catalog/list-kinds";
import { attributeWhere, brandWhere, categoryWhere, colourWhere, sizeChartWhere } from "@/modules/catalog/trash";
import { MANAGE } from "@/modules/system/trash-rules";
import { ListItemButton } from "./list-item-button";

type Named = { id: string; nameEn: string; nameBn: string | null };
type Loaded = {
  total: number;
  page: number;
  pages: number;
  /** Titles of the columns between the name and the number of shoes. */
  extra: string[];
  rows: { item: ListItem; name: ReactNode; label: string; cells: ReactNode[]; shoes: number }[];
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
        extra: [t("main")],
        rows: tree.slice(window.skip, window.skip + window.take).map((c) => ({
          item: { ...base(c), parentId: c.parentId ?? "" },
          label: nameOf(c, locale),
          name: <span className={c.parentId ? "pl-5 font-normal" : ""}>{nameOf(c, locale)}</span>,
          cells: [c.parent ? nameOf(c.parent, locale) : ""],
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

  return (
    <Page title={t("title")} intro={t("intro")} actions={<ListItemButton entity={entity} parents={parents} />}>
      <nav aria-label={t("title")} className="flex gap-1 overflow-x-auto border-b border-line">
        {tabs.map((s) => (
          <Link
            key={s}
            href={`/lists/${s}`}
            aria-current={s === slug ? "page" : undefined}
            className={cn(
              "flex min-h-11 items-center border-b-3 px-3 font-semibold whitespace-nowrap text-inherit no-underline",
              s === slug ? "border-primary" : "border-transparent text-muted hover:text-text",
            )}
          >
            {t(s)}
          </Link>
        ))}
      </nav>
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
        columns={[t("name"), ...list.extra, t("shoes")]}
        rows={list.rows.map((r) => ({
          id: r.item.id,
          name: r.label,
          cells: [r.name, ...r.cells, formatNumber(r.shoes, locale)],
          action: <ListItemButton entity={entity} parents={parents} item={r.item} name={r.label} />,
        }))}
      />
    </Page>
  );
}
