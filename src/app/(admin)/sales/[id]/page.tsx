import { getLocale, getTranslations } from "next-intl/server";
import Link from "next/link";
import { notFound } from "next/navigation";
import { NoAccess, Page } from "@/components/layout/page";
import { Receipt } from "@/components/receipt";
import { Card } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { db } from "@/lib/db";
import { formatDateTime, formatNumber } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { nameOf } from "@/lib/names";
import { fromPoisha, toPoisha } from "@/lib/poisha";
import { can } from "@/modules/access/permissions";
import { requireActor } from "@/modules/access/session";
import { seesSales, usesDrawer } from "@/modules/selling/access";
import { receiptOf } from "@/modules/selling/receipt";
import { receiptShop } from "@/modules/selling/words";
import { getShop } from "@/modules/shop/settings";
import { PrintBill, VoidBill } from "./bill-buttons";

export default async function SalePage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireActor();
  if (!seesSales(actor)) return <NoAccess />;
  const { id } = await params;
  const sale = await db.sale.findUnique({ where: { id }, include: { lines: { orderBy: { sort: "asc" } }, shift: true } });
  if (!sale) notFound();
  const [t, locale, shop, receipt] = await Promise.all([getTranslations("sales"), getLocale(), getShop(), receiptOf(db, id)]);
  const words = receiptShop(shop);
  const isVoid = sale.status === "void";
  const closed = sale.shift.closedAt !== null;
  const seesCost = can(actor, "cost.view");
  // Profit = what was paid without VAT, minus the cost saved at the moment of sale (PRD section 8).
  const known = sale.lines.every((l) => l.unitCost !== null);
  const cost = sale.lines.reduce((sum, l) => sum + toPoisha(l.unitCost ?? "0") * l.pairs, 0);
  const profit = toPoisha(sale.total) - toPoisha(sale.vat) - cost;
  return (
    <Page
      title={sale.number}
      intro={formatDateTime(sale.at, locale)}
      actions={
        <>
          <Link href="/sales" className={buttonVariants()}>
            {t("back")}
          </Link>
          {can(actor, "sales.void") && !isVoid && (!closed || actor.isAdmin) && (
            <VoidBill id={id} number={sale.number} pairs={sale.pairs} total={formatMoney(sale.total, locale)} closed={closed} />
          )}
          <PrintBill sale={receipt} shop={words} />
        </>
      }
    >
      {isVoid && (
        <p className="rounded-card border border-danger bg-surface px-5 py-3 font-semibold text-danger">
          {t("voidedBy", { name: sale.voidedByName ?? "", when: formatDateTime(sale.voidedAt!, locale), reason: sale.voidReason ?? "" })}
        </p>
      )}
      <div className="grid items-start gap-4.5 lg:grid-cols-[auto_minmax(0,1fr)]">
        <div className="max-w-full overflow-x-auto rounded-card bg-stage p-5">
          <div className="bg-white p-[4mm] shadow-md">
            <Receipt sale={receipt} shop={words} duplicate={false} />
          </div>
        </div>
        <div className="flex min-w-0 flex-col gap-4.5">
          <Card>
            <ul className="-my-2">
              {sale.lines.map((l) => (
                <li key={l.id} className="flex items-center gap-4 border-t border-line py-3 first:border-t-0">
                  <span className="mr-auto">
                    <strong>{nameOf(l, locale)}</strong>
                    <span className="block text-sm text-muted">{`${nameOf({ nameEn: l.colourEn, nameBn: l.colourBn }, locale)}, ${l.articleNumber}`}</span>
                    {seesCost && l.unitCost && <span className="block text-sm text-muted tabular-nums">{`${t("cost")} ${formatMoney(l.unitCost, locale)}`}</span>}
                  </span>
                  <span className="text-2xl font-bold tabular-nums">{l.sizeLabel}</span>
                  <span className="tabular-nums">{`× ${formatNumber(l.pairs, locale)}`}</span>
                  <strong className="min-w-20 text-right tabular-nums">{formatMoney(l.total, locale)}</strong>
                </li>
              ))}
            </ul>
            {sale.approvedByName && <p className="text-muted">{t("approvedBy", { name: sale.approvedByName })}</p>}
            {seesCost && !isVoid && (
              <p className="flex justify-between border-t border-line pt-3 font-semibold tabular-nums">
                <span>{t("profit")}</span>
                {known ? <span className={profit < 0 ? "text-danger" : "text-success"}>{formatMoney(fromPoisha(profit), locale)}</span> : <span className="font-normal text-muted">{t("noCost")}</span>}
              </p>
            )}
          </Card>
          {usesDrawer(actor) && closed && (
            <Link href={`/cash/${sale.shiftId}`} className={buttonVariants({ className: "self-start" })}>
              {t("drawer")}
            </Link>
          )}
        </div>
      </div>
    </Page>
  );
}
