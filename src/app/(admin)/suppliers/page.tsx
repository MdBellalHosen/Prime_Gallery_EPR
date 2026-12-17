import { getLocale, getTranslations } from "next-intl/server";
import Link from "next/link";
import { DataList } from "@/components/data-list/data-list";
import { NoAccess, Page } from "@/components/layout/page";
import { buttonVariants } from "@/components/ui/button";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { pageWindow, readSearch, type ListSearch } from "@/lib/paging";
import { can } from "@/modules/access/permissions";
import { requireActor } from "@/modules/access/session";
import { seesDue, seesSuppliers } from "@/modules/purchasing/access";
import { dues } from "@/modules/purchasing/ledger";
import { fromPoisha } from "@/modules/purchasing/math";
import { supplierWhere } from "@/modules/purchasing/trash";
import { Due } from "./due";
import { SupplierButton } from "./supplier-dialog";

export default async function SuppliersPage({ searchParams }: { searchParams: ListSearch }) {
  const actor = await requireActor();
  if (!seesSuppliers(actor)) return <NoAccess />;
  const manages = can(actor, "suppliers.manage");
  const showDue = seesDue(actor);
  const [t, locale, search] = await Promise.all([getTranslations("suppliers"), getLocale(), readSearch(searchParams)]);
  const where = supplierWhere(search.q);
  const total = await db.supplier.count({ where });
  const { page, pages, skip, take } = pageWindow(search.page, total);
  const [suppliers, live] = await Promise.all([
    db.supplier.findMany({
      where,
      orderBy: [{ name: "asc" }, { id: "asc" }],
      skip,
      take,
      include: { purchases: { where: { deletedAt: null }, orderBy: { date: "desc" }, take: 1 } },
    }),
    db.supplier.findMany({ where: { deletedAt: null }, select: { id: true } }),
  ]);
  const due = showDue ? await dues(db, live.map((s) => s.id)) : new Map<string, number>();
  const owed = [...due.values()].reduce((sum, d) => sum + Math.max(0, d), 0);

  return (
    <Page
      title={t("title")}
      intro={owed ? t("totalDue", { amount: formatMoney(fromPoisha(owed), locale) }) : undefined}
      actions={manages && <SupplierButton seesDue={showDue} />}
    >
      <DataList
        entity="supplier"
        bulk={manages && can(actor, "bulk.delete")}
        canDelete={manages}
        actionLabel={t("open")}
        q={search.q}
        total={total}
        page={page}
        pages={pages}
        searchLabel={t("search")}
        emptyText={t("empty")}
        columns={[t("name"), t("phone"), ...(showDue ? [t("due")] : []), t("lastPurchase")]}
        rows={suppliers.map((s) => ({
          id: s.id,
          name: s.name,
          cells: [
            <span key="name">
              {s.name}
              {s.contact && <span className="block text-sm font-normal text-muted">{s.contact}</span>}
            </span>,
            <span key="phone" className="tabular-nums">
              {s.phone}
            </span>,
            ...(showDue ? [<Due key="due" amount={due.get(s.id) ?? 0} />] : []),
            s.purchases[0] ? formatDate(s.purchases[0].date, locale) : "",
          ],
          action: (
            <Link href={`/suppliers/${s.id}`} aria-label={t("openName", { name: s.name })} className={buttonVariants()}>
              {t("open")}
            </Link>
          ),
        }))}
      />
    </Page>
  );
}
