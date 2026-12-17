import { getTranslations } from "next-intl/server";
import { NoAccess, Page } from "@/components/layout/page";
import { Pager } from "@/components/layout/pager";
import { SearchBox } from "@/components/layout/search-box";
import { Card } from "@/components/ui/card";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { pageWindow, readSearch, type ListSearch } from "@/lib/paging";
import { can } from "@/modules/access/permissions";
import { requireActor } from "@/modules/access/session";
import { articleWhere } from "@/modules/catalog/trash";
import { MovementTable, movementParts } from "../movement-table";
import { StockTabs } from "../tabs";

export default async function MovementsPage({ searchParams }: { searchParams: ListSearch }) {
  const actor = await requireActor();
  if (!can(actor, "inventory.manage")) return <NoAccess />;
  const [t, search] = await Promise.all([getTranslations("stock"), readSearch(searchParams)]);
  const { q } = search;
  const contains = { contains: q, mode: "insensitive" as const };
  // An SKU or barcode finds one size only. Everything else finds whole shoes.
  const exact = q ? await db.variant.findFirst({ where: { OR: [{ sku: { equals: q, mode: "insensitive" } }, { barcode: q }] } }) : null;
  const where: Prisma.StockMovementWhereInput = exact
    ? { variantId: exact.id }
    : { variant: { articleColour: { article: { deletedAt: null } } }, ...(q && { OR: [{ refLabel: contains }, { variant: { articleColour: { article: articleWhere(q) } } }] }) };
  const total = await db.stockMovement.count({ where });
  const { page, pages, skip, take } = pageWindow(search.page, total);
  const rows = await db.stockMovement.findMany({ where, orderBy: { id: "desc" }, skip, take, include: movementParts });
  return (
    <Page title={t("title")}>
      <StockTabs current="/stock/movements" />
      <SearchBox q={q} label={t("movesSearch")} path="/stock/movements" />
      <Card>
        <MovementTable rows={rows} withShoe />
      </Card>
      <Pager page={page} pages={pages} href={(p) => `/stock/movements?${new URLSearchParams({ ...(q && { q }), page: String(p) })}`} />
    </Page>
  );
}
