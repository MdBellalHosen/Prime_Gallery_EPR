import { ChevronRight } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import Link from "next/link";
import { NoAccess, Page } from "@/components/layout/page";
import { Pager } from "@/components/layout/pager";
import { SearchBox } from "@/components/layout/search-box";
import { shapeFor, ShoePicture, Swatch } from "@/components/shoe-art";
import { buttonVariants } from "@/components/ui/button";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { formatNumber } from "@/lib/format";
import { nameOf } from "@/lib/names";
import { pageWindow, readSearch } from "@/lib/paging";
import { cn } from "@/lib/utils";
import { can } from "@/modules/access/permissions";
import { requireActor } from "@/modules/access/session";
import { articleWhere } from "@/modules/catalog/trash";
import { isLow, lowArticles } from "@/modules/inventory/low";
import { SELLABLE } from "@/modules/inventory/stock";
import { StockTabs } from "./tabs";

const SHOW = ["all", "low", "aside"] as const;
type Search = Promise<{ q?: string; page?: string; show?: string | string[] }>;

export default async function StockPage({ searchParams }: { searchParams: Search }) {
  const actor = await requireActor();
  if (!can(actor, "inventory.manage")) return <NoAccess />;
  const [t, locale, { q, page: wanted }, raw] = await Promise.all([getTranslations("stock"), getLocale(), readSearch(searchParams), searchParams]);
  const show = SHOW.find((s) => s === raw.show) ?? "all";
  const low = await lowArticles(db);
  const aside: Prisma.ArticleWhereInput = {
    deletedAt: null,
    colours: { some: { variants: { some: { balances: { some: { pairs: { gt: 0 }, status: { notIn: SELLABLE } } } } } } },
  };
  const filter: Record<(typeof SHOW)[number], Prisma.ArticleWhereInput> = { all: {}, low: { id: { in: low } }, aside };
  const where = { AND: [articleWhere(q), filter[show]] };
  const [total, asideCount] = await Promise.all([db.article.count({ where }), db.article.count({ where: aside })]);
  const { page, pages, skip, take } = pageWindow(wanted, total);
  const articles = await db.article.findMany({
    where,
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    skip,
    take,
    include: {
      category: { include: { parent: true } },
      colours: {
        orderBy: { sort: "asc" },
        include: {
          colour: true,
          images: { orderBy: { sort: "asc" }, take: 1 },
          variants: { include: { size: true, balances: { where: { pairs: { not: 0 } }, include: { location: true } } } },
        },
      },
    },
  });
  const n = (value: number) => formatNumber(value, locale);
  const address = (next: { show?: string; page?: number }) => {
    const params = new URLSearchParams({ ...(q && { q }) });
    const view = next.show ?? show;
    if (view !== "all") params.set("show", view);
    if (next.page && next.page > 1) params.set("page", String(next.page));
    return params.size ? `/stock?${params}` : "/stock";
  };
  const counts = { all: null, low: low.length, aside: asideCount };

  return (
    <Page title={t("title")}>
      <StockTabs current="/stock" />
      <div className="flex flex-wrap items-center gap-3">
        <SearchBox q={q} label={t("search")} path="/stock" keep={show === "all" ? {} : { show }} />
        <div className="flex flex-wrap gap-2">
          {SHOW.map((s) => (
            <Link
              key={s}
              href={address({ show: s })}
              aria-current={s === show ? "true" : undefined}
              className={buttonVariants({ className: s === show ? "border-primary bg-surface-2 ring-1 ring-primary" : "" })}
            >
              {t(s)}
              {counts[s] !== null && <span className="text-muted tabular-nums">{n(counts[s])}</span>}
            </Link>
          ))}
        </div>
      </div>
      {!articles.length && (
        <p className="rounded-card bg-surface px-6 py-12 text-center text-muted">{t(show === "low" ? "noLow" : show === "aside" ? "noAside" : "empty")}</p>
      )}
      {articles.map((a) => {
        const name = nameOf(a, locale);
        const variants = a.colours.flatMap((c) => c.variants);
        const sizes = [...new Map(variants.map((v) => [v.size.id, v.size])).values()].sort((x, y) => x.sort - y.sort);
        const balances = variants.flatMap((v) => v.balances);
        const racks = [...new Set(balances.map((b) => b.location.code))].sort((x, y) => x.localeCompare(y, "en", { numeric: true }));
        const away = balances.filter((b) => !SELLABLE.includes(b.status)).reduce((sum, b) => sum + b.pairs, 0);
        return (
          <section key={a.id} aria-label={name} className="flex flex-wrap items-center gap-x-4 gap-y-4 rounded-card bg-surface p-4 sm:px-5">
            <div className="flex min-w-50 flex-1 items-center gap-3.5">
              <ShoePicture
                photo={a.colours.flatMap((c) => c.images)[0]?.key ?? null}
                shape={shapeFor(a.category?.nameEn)}
                hex={a.colours[0]?.colour.hex ?? "#8a919e"}
              />
              <div>
                <h2 className="text-[17px] leading-tight font-semibold">{name}</h2>
                <p className="text-muted tabular-nums">{a.number}</p>
                {racks.length > 0 && <p className="max-w-56 text-sm text-muted">{[...racks.slice(0, 3), ...(racks.length > 3 ? [`+${racks.length - 3}`] : [])].join(", ")}</p>}
                {away > 0 && <p className="text-sm font-medium text-warning">{t("notForSale", { pairs: n(away) })}</p>}
              </div>
            </div>
            <Link href={`/stock/${a.id}`} aria-label={t("openName", { name })} className={buttonVariants({ size: "icon", className: "sm:order-last" })}>
              <ChevronRight size={20} aria-hidden />
            </Link>
            <div className="max-w-full overflow-x-auto">
              <table className="border-separate border-spacing-1 text-center tabular-nums">
                <thead>
                  <tr>
                    <td />
                    {sizes.map((s) => (
                      <th key={s.id} scope="col" className="min-w-10 font-medium text-muted">
                        {s.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {a.colours.map((c) => (
                    <tr key={c.id}>
                      <th scope="row" className="pr-1">
                        <Swatch hex={c.colour.hex} name={nameOf(c.colour, locale)} />
                      </th>
                      {sizes.map((s) => {
                        const v = c.variants.find((x) => x.sizeId === s.id);
                        if (!v) return <td key={s.id} />;
                        const sellable = v.balances.filter((b) => SELLABLE.includes(b.status)).reduce((sum, b) => sum + b.pairs, 0);
                        const warn = a.active && isLow(sellable, v.reorderLevel, a.category);
                        return (
                          <td
                            key={s.id}
                            title={warn ? t(sellable ? "lowMark" : "outMark") : undefined}
                            className={cn(
                              "rounded-box border px-1 py-0.5 text-base font-bold",
                              sellable <= 0 ? "border-dashed border-danger text-danger" : warn ? "border-warning text-warning" : "border-transparent bg-surface-2",
                            )}
                          >
                            {n(sellable)}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        );
      })}
      <Pager page={page} pages={pages} href={(p) => address({ page: p })} />
    </Page>
  );
}
