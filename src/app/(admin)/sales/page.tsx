import { getLocale, getTranslations } from "next-intl/server";
import Link from "next/link";
import { redirect } from "next/navigation";
import { NoAccess, Page } from "@/components/layout/page";
import { Pager } from "@/components/layout/pager";
import { SearchBox } from "@/components/layout/search-box";
import { buttonVariants } from "@/components/ui/button";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { formatDateTime, formatNumber, toLatinDigits } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { pageWindow, readSearch, type ListSearch } from "@/lib/paging";
import { requireActor } from "@/modules/access/session";
import { ownSales, seesAllSales, seesSales } from "@/modules/selling/access";
import { invoiceNumber } from "@/modules/selling/math";

export default async function SalesPage({ searchParams }: { searchParams: ListSearch }) {
  const actor = await requireActor();
  if (!seesSales(actor)) return <NoAccess />;
  const [t, tm, locale, search] = await Promise.all([getTranslations("sales"), getTranslations("method"), getLocale(), readSearch(searchParams)]);
  const typed = toLatinDigits(search.q);
  // The barcode of a receipt is the short form of its number.
  const number = (invoiceNumber(typed) ?? typed).toUpperCase();
  const exact = search.q ? await db.sale.findFirst({ where: { number }, select: { id: true } }) : null;
  if (exact) redirect(`/sales/${exact.id}`);
  const text = { contains: typed, mode: "insensitive" as const };
  const found: Prisma.SaleWhereInput = search.q
    ? { OR: [{ number: text }, { customer: { OR: [{ phone: text }, { name: text }] } }, { payments: { some: { reference: text } } }, { lines: { some: { OR: [{ nameEn: text }, { nameBn: text }, { articleNumber: text }, { sku: text }] } } }] }
    : {};
  const where = { AND: [ownSales(actor), found] };
  const total = await db.sale.count({ where });
  const { page, pages, skip, take } = pageWindow(search.page, total);
  const sales = await db.sale.findMany({ where, orderBy: [{ at: "desc" }, { id: "desc" }], skip, take, include: { customer: true, payments: true } });
  return (
    <Page title={t("title")} intro={seesAllSales(actor) ? undefined : t("ownOnly")}>
      <SearchBox q={search.q} label={t("search")} path="/sales" />
      <div className="overflow-x-auto rounded-card bg-surface">
        {sales.length ? (
          <table className="w-full min-w-max border-separate border-spacing-0">
            <thead>
              <tr className="text-left text-muted [&>th]:border-b [&>th]:border-line [&>th]:px-3 [&>th]:py-3 [&>th]:font-medium [&>th:first-child]:pl-5 [&>th:last-child]:pr-5">
                <th scope="col">{t("number")}</th>
                <th scope="col">{t("customer")}</th>
                <th scope="col" className="text-right">
                  {t("pairs")}
                </th>
                <th scope="col">{t("paidBy")}</th>
                <th scope="col" className="text-right">
                  {t("total")}
                </th>
                <th />
              </tr>
            </thead>
            <tbody>
              {sales.map((s) => {
                const isVoid = s.status === "void";
                return (
                  <tr key={s.id} className="[&>*]:border-b [&>*]:border-line [&>*]:px-3 [&>*]:py-2.5 [&>*:first-child]:pl-5 [&>*:last-child]:pr-5 last:[&>*]:border-b-0">
                    <th scope="row" className="text-left font-semibold tabular-nums">
                      {s.number}
                      <span className="block text-sm font-normal text-muted">{formatDateTime(s.at, locale)}</span>
                    </th>
                    <td>
                      {s.customer?.name}
                      {s.customer && <span className="block text-sm text-muted tabular-nums">{s.customer.phone}</span>}
                    </td>
                    <td className="text-right tabular-nums">{formatNumber(s.pairs, locale)}</td>
                    <td>{[...new Set(s.payments.map((p) => tm(p.method)))].join(", ")}</td>
                    <td className="text-right tabular-nums">
                      <strong className={isVoid ? "text-muted line-through" : ""}>{formatMoney(s.total, locale)}</strong>
                      {isVoid && <span className="block font-semibold text-danger">{t("void")}</span>}
                    </td>
                    <td className="text-right">
                      <Link href={`/sales/${s.id}`} aria-label={t("openName", { number: s.number })} className={buttonVariants()}>
                        {t("open")}
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <p className="px-6 py-12 text-center text-muted">{t(search.q ? "none" : "empty")}</p>
        )}
      </div>
      <Pager page={page} pages={pages} href={(p) => `/sales?${new URLSearchParams({ ...(search.q && { q: search.q }), page: String(p) })}`} />
    </Page>
  );
}
