import { Download, Plus, Upload } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import Link from "next/link";
import { DataList } from "@/components/data-list/data-list";
import { NoAccess, Page } from "@/components/layout/page";
import { shapeFor, ShoePicture, Swatch } from "@/components/shoe-art";
import { buttonVariants } from "@/components/ui/button";
import { db } from "@/lib/db";
import { formatNumber } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { nameOf } from "@/lib/names";
import { pageWindow, readSearch, type ListSearch } from "@/lib/paging";
import { can } from "@/modules/access/permissions";
import { requireActor } from "@/modules/access/session";
import { articleWhere } from "@/modules/catalog/trash";

export default async function ShoesPage({ searchParams }: { searchParams: ListSearch }) {
  const actor = await requireActor();
  if (!can(actor, "products.manage")) return <NoAccess />;
  const [t, tl, locale, search] = await Promise.all([
    getTranslations("shoes"),
    getTranslations("list"),
    getLocale(),
    readSearch(searchParams),
  ]);
  const where = articleWhere(search.q);
  const total = await db.article.count({ where });
  const { page, pages, skip, take } = pageWindow(search.page, total);
  const articles = await db.article.findMany({
    where,
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    skip,
    take,
    include: {
      brand: true,
      category: { include: { parent: true } },
      colours: {
        orderBy: { sort: "asc" },
        include: {
          colour: true,
          images: { orderBy: { sort: "asc" }, take: 1 },
          variants: { include: { size: true, balances: true } },
        },
      },
    },
  });
  const n = (value: number) => formatNumber(value, locale);

  return (
    <Page
      title={t("title")}
      actions={
        <>
          <a href={`/shoes/export${search.q ? `?${new URLSearchParams({ q: search.q })}` : ""}`} download className={buttonVariants()}>
            <Download size={19} aria-hidden />
            {t("export")}
          </a>
          {can(actor, "inventory.manage") && (
            <Link href="/shoes/import" className={buttonVariants()}>
              <Upload size={19} aria-hidden />
              {t("import")}
            </Link>
          )}
          <Link href="/shoes/new" className={buttonVariants({ variant: "primary" })}>
            <Plus size={20} aria-hidden />
            {t("add")}
          </Link>
        </>
      }
    >
      <DataList
        entity="article"
        bulk={can(actor, "bulk.delete")}
        q={search.q}
        total={total}
        page={page}
        pages={pages}
        searchLabel={t("search")}
        emptyText={t("empty")}
        columns={[t("shoe"), t("category"), t("colours"), t("bySize"), t("total"), t("price")]}
        rows={articles.map((a) => {
          const name = nameOf(a, locale);
          const sizes = new Map<string, { sort: number; pairs: number }>();
          for (const v of a.colours.flatMap((c) => c.variants)) {
            const cell = sizes.get(v.size.label) ?? { sort: v.size.sort, pairs: 0 };
            cell.pairs += v.balances.reduce((sum, b) => sum + b.pairs, 0);
            sizes.set(v.size.label, cell);
          }
          const grid = [...sizes].sort((x, y) => x[1].sort - y[1].sort);
          const category = a.category && !a.category.deletedAt ? a.category : null;
          return {
            id: a.id,
            name,
            cells: [
              <span key="shoe" className="flex min-w-60 items-center gap-3.5">
                <ShoePicture
                  photo={a.colours.flatMap((c) => c.images)[0]?.key ?? null}
                  shape={shapeFor(category?.nameEn)}
                  hex={a.colours[0]?.colour.hex ?? "#8a919e"}
                />
                <span>
                  <span className="block text-[17px] leading-tight">{name}</span>
                  <span className="font-normal text-muted tabular-nums">
                    {a.number}
                    {a.brand && !a.brand.deletedAt && ` · ${nameOf(a.brand, locale)}`}
                  </span>
                  {!a.active && <span className="block text-sm font-medium text-warning">{t("hidden")}</span>}
                </span>
              </span>,
              category ? (
                <span key="category">
                  {nameOf(category, locale)}
                  {category.parent && <span className="block text-sm text-muted">{nameOf(category.parent, locale)}</span>}
                </span>
              ) : (
                <span key="category" className="text-muted">
                  {t("noCategory")}
                </span>
              ),
              <span key="colours" className="flex max-w-32 flex-wrap gap-1.5">
                {a.colours.map((c) => (
                  <Swatch key={c.id} hex={c.colour.hex} name={nameOf(c.colour, locale)} />
                ))}
              </span>,
              <span key="sizes" className="flex gap-1 tabular-nums">
                {grid.map(([label, { pairs }]) => (
                  <span
                    key={label}
                    className={`min-w-9 rounded-box border px-1 py-0.5 text-center leading-tight ${pairs > 0 ? "border-transparent bg-surface-2" : "border-dashed border-danger"}`}
                  >
                    <span className="block text-[13px] text-muted">{label}</span>
                    <strong className={`text-base ${pairs > 0 ? "" : "text-danger"}`}>{n(pairs)}</strong>
                  </span>
                ))}
              </span>,
              <strong key="total" className="tabular-nums">
                {n(grid.reduce((sum, [, s]) => sum + s.pairs, 0))}
              </strong>,
              <strong key="price" className="tabular-nums">
                {formatMoney(a.salePrice, locale)}
              </strong>,
            ],
            action: (
              <Link href={`/shoes/${a.id}`} aria-label={tl("editName", { name })} className={buttonVariants()}>
                {tl("edit")}
              </Link>
            ),
          };
        })}
      />
    </Page>
  );
}
