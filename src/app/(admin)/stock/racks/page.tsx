import { getLocale, getTranslations } from "next-intl/server";
import { DataList } from "@/components/data-list/data-list";
import { NoAccess, Page } from "@/components/layout/page";
import { db } from "@/lib/db";
import { formatNumber } from "@/lib/format";
import { pageWindow, readSearch, type ListSearch } from "@/lib/paging";
import { can } from "@/modules/access/permissions";
import { requireActor } from "@/modules/access/session";
import { locationWhere } from "@/modules/inventory/trash";
import { StockTabs } from "../tabs";
import { AddRacks, EditRack } from "./rack-buttons";

export default async function RacksPage({ searchParams }: { searchParams: ListSearch }) {
  const actor = await requireActor();
  if (!can(actor, "inventory.manage")) return <NoAccess />;
  const [t, locale, search] = await Promise.all([getTranslations("stock"), getLocale(), readSearch(searchParams)]);
  const all = await db.location.findMany({ where: locationWhere(search.q), select: { id: true, code: true, isDefault: true } });
  // R2 before R10, which the database cannot sort.
  all.sort((a, b) => Number(b.isDefault) - Number(a.isDefault) || a.code.localeCompare(b.code, "en", { numeric: true }));
  const { page, pages, skip, take } = pageWindow(search.page, all.length);
  const racks = all.slice(skip, skip + take);
  const pairs = new Map(
    (await db.stockBalance.groupBy({ by: ["locationId"], where: { locationId: { in: racks.map((r) => r.id) } }, _sum: { pairs: true } })).map((b) => [
      b.locationId,
      b._sum.pairs ?? 0,
    ]),
  );
  return (
    <Page title={t("title")} actions={<AddRacks />}>
      <StockTabs current="/stock/racks" />
      <p className="text-muted">{t("racksIntro")}</p>
      <DataList
        entity="location"
        bulk={can(actor, "bulk.delete")}
        q={search.q}
        total={all.length}
        page={page}
        pages={pages}
        searchLabel={t("racksSearch")}
        emptyText={t("racksEmpty")}
        columns={[t("code"), t("pairs"), t("isDefault")]}
        rows={racks.map((r) => ({
          id: r.id,
          name: r.code,
          cells: [
            <span key="code" className="text-lg tabular-nums">
              {r.code}
            </span>,
            <span key="pairs" className="tabular-nums">
              {formatNumber(pairs.get(r.id) ?? 0, locale)}
            </span>,
            r.isDefault ? "✓" : "",
          ],
          action: <EditRack rack={r} />,
        }))}
      />
    </Page>
  );
}
