import { Plus } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import Link from "next/link";
import { DataList } from "@/components/data-list/data-list";
import { NoAccess, Page } from "@/components/layout/page";
import { buttonVariants } from "@/components/ui/button";
import { db } from "@/lib/db";
import { formatDate, formatNumber } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { pageWindow, readSearch, type ListSearch } from "@/lib/paging";
import { can } from "@/modules/access/permissions";
import { requireActor } from "@/modules/access/session";
import { buys, receives, seesPurchases } from "@/modules/purchasing/access";
import { purchaseWhere } from "@/modules/purchasing/trash";
import { PurchaseStatus } from "./status";

export default async function PurchasesPage({ searchParams }: { searchParams: ListSearch }) {
  const actor = await requireActor();
  if (!seesPurchases(actor)) return <NoAccess />;
  const seesCost = can(actor, "cost.view");
  // Only the Admin can delete purchases (PRD 6.17).
  const deletes = actor.isAdmin;
  const [t, tp, locale, search] = await Promise.all([
    getTranslations("purchases"),
    getTranslations("purchase"),
    getLocale(),
    readSearch(searchParams),
  ]);
  const where = purchaseWhere(search.q);
  const total = await db.purchase.count({ where });
  const { page, pages, skip, take } = pageWindow(search.page, total);
  const purchases = await db.purchase.findMany({
    where,
    orderBy: [{ date: "desc" }, { createdAt: "desc" }, { id: "asc" }],
    skip,
    take,
    include: { supplier: true },
  });

  return (
    <Page
      title={t("title")}
      actions={
        buys(actor) && (
          <Link href="/purchases/new" className={buttonVariants({ variant: "primary" })}>
            <Plus size={20} aria-hidden />
            {t("add")}
          </Link>
        )
      }
    >
      <DataList
        entity="purchase"
        bulk={deletes}
        canDelete={deletes}
        actionLabel={t("open")}
        q={search.q}
        total={total}
        page={page}
        pages={pages}
        searchLabel={t("search")}
        emptyText={t("empty")}
        columns={[t("number"), t("supplier"), t("date"), t("pairs"), ...(seesCost ? [t("total")] : []), t("status")]}
        rows={purchases.map((p) => ({
          id: p.id,
          name: p.number,
          cells: [
            <span key="number" className="tabular-nums">
              {p.number}
              {p.reference && <span className="block text-sm font-normal text-muted">{p.reference}</span>}
            </span>,
            p.supplier.name,
            formatDate(p.date, locale),
            <span key="pairs" className="tabular-nums">
              {formatNumber(p.pairs, locale)}
            </span>,
            ...(seesCost
              ? [
                  <strong key="total" className="tabular-nums">
                    {formatMoney(p.total, locale)}
                  </strong>,
                ]
              : []),
            <PurchaseStatus key="status" purchase={p} />,
          ],
          action: (
            <>
              {receives(actor) && p.receivedPairs < p.pairs && (
                <Link href={`/purchases/${p.id}/receive`} aria-label={tp("receiveTitle", { number: p.number })} className={buttonVariants({ variant: "primary" })}>
                  {tp("receive")}
                </Link>
              )}
              <Link href={`/purchases/${p.id}`} aria-label={t("openName", { number: p.number })} className={buttonVariants()}>
                {t("open")}
              </Link>
            </>
          ),
        }))}
      />
    </Page>
  );
}
