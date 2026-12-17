import { getLocale, getTranslations } from "next-intl/server";
import Link from "next/link";
import { notFound } from "next/navigation";
import { NoAccess, Page } from "@/components/layout/page";
import { Card } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { db } from "@/lib/db";
import { formatMoney } from "@/lib/money";
import { nameOf } from "@/lib/names";
import { can } from "@/modules/access/permissions";
import { requireActor } from "@/modules/access/session";
import { categoryLevel } from "@/modules/inventory/low";
import { loadRacks } from "@/modules/purchasing/view";
import { MovementTable, movementParts } from "../movement-table";
import { StockGrid, type GridColour } from "./stock-grid";

export default async function ShoeStockPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireActor();
  if (!can(actor, "inventory.manage")) return <NoAccess />;
  const { id } = await params;
  const article = await db.article.findUnique({
    where: { id, deletedAt: null },
    include: {
      category: { include: { parent: true } },
      colours: {
        orderBy: { sort: "asc" },
        include: { colour: true, variants: { include: { size: true, balances: { where: { pairs: { not: 0 } }, include: { location: true } } } } },
      },
    },
  });
  if (!article) notFound();
  const [t, ts, locale, racks, moves] = await Promise.all([
    getTranslations("stock"),
    getTranslations("shoe"),
    getLocale(),
    loadRacks(),
    db.stockMovement.findMany({ where: { variant: { articleColour: { articleId: id } } }, orderBy: { id: "desc" }, take: 30, include: movementParts }),
  ]);
  const seesCost = can(actor, "cost.view");
  const level = categoryLevel(article.category);
  const sizes = [...new Map(article.colours.flatMap((c) => c.variants.map((v) => [v.sizeId, v.size]))).values()].sort((a, b) => a.sort - b.sort);
  const colours: GridColour[] = article.colours.map((c) => ({
    id: c.id,
    name: nameOf(c.colour, locale),
    hex: c.colour.hex,
    cells: c.variants.map((v) => ({
      variantId: v.id,
      sizeId: v.sizeId,
      size: v.size.label,
      level: v.reorderLevel ?? level,
      places: v.balances
        .map((b) => ({ locationId: b.locationId, rack: b.location.code, status: b.status, pairs: b.pairs }))
        .sort((a, b) => Number(a.status !== "available") - Number(b.status !== "available") || b.pairs - a.pairs),
      // Only added for people who may see cost.
      ...(seesCost && v.averageCost && { cost: formatMoney(v.averageCost, locale) }),
    })),
  }));
  const total = colours.flatMap((c) => c.cells.flatMap((v) => v.places)).reduce((sum, p) => sum + p.pairs, 0);

  return (
    <Page
      title={nameOf(article, locale)}
      intro={`${article.number}, ${t("pairsTotal", { pairs: total })}`}
      actions={
        <>
          {can(actor, "products.manage") && (
            <Link href={`/shoes/${id}`} className={buttonVariants()}>
              {ts("tabDetails")}
            </Link>
          )}
          <Link href="/stock" className={buttonVariants()}>
            {t("title")}
          </Link>
        </>
      }
    >
      <Card title={t("grid")} intro={t("gridIntro")}>
        <StockGrid
          colours={colours}
          sizes={sizes.map((s) => ({ id: s.id, label: s.label }))}
          racks={racks}
          warns={article.active}
          canStatus={can(actor, "inventory.status")}
        />
      </Card>
      <Card title={t("history")}>
        <MovementTable rows={moves} withShoe={false} />
        {moves.length === 30 && (
          <Link href={`/stock/movements?q=${encodeURIComponent(article.number)}`} className={buttonVariants({ className: "self-start" })}>
            {t("allHistory")}
          </Link>
        )}
      </Card>
    </Page>
  );
}
