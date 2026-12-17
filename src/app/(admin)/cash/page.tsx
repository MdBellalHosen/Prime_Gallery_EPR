import { getLocale, getTranslations } from "next-intl/server";
import Link from "next/link";
import { NoAccess, Page } from "@/components/layout/page";
import { Pager } from "@/components/layout/pager";
import { Card } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { db } from "@/lib/db";
import { formatDate, formatDateTime, formatTime } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { pageWindow, readSearch, type ListSearch } from "@/lib/paging";
import { toPoisha } from "@/lib/poisha";
import { can } from "@/modules/access/permissions";
import { requireActor } from "@/modules/access/session";
import { openShiftOf } from "@/modules/cash/shift";
import { takesMoney, usesDrawer } from "@/modules/selling/access";
import { CountDrawer, MoveCash, OpenDrawerForm } from "./cash-forms";
import { Difference } from "./difference";

export default async function CashPage({ searchParams }: { searchParams: ListSearch }) {
  const actor = await requireActor();
  if (!usesDrawer(actor)) return <NoAccess />;
  const all = can(actor, "shift.all");
  const [t, locale, search, open] = await Promise.all([getTranslations("cash"), getLocale(), readSearch(searchParams), openShiftOf(db)]);
  const mine = open && (all || open.openedById === actor.id);
  // A cashier sees only own drawers (PRD section 3).
  const where = { closedAt: { not: null }, ...(!all && { openedById: actor.id }) };
  const total = await db.shift.count({ where });
  const { page, pages, skip, take } = pageWindow(search.page, total);
  const [past, bills, moves] = await Promise.all([
    db.shift.findMany({ where, orderBy: { openedAt: "desc" }, skip, take }),
    mine ? db.sale.count({ where: { shiftId: open.id, status: "completed" } }) : 0,
    mine ? db.cashMovement.findMany({ where: { shiftId: open.id }, orderBy: { at: "desc" } }) : [],
  ]);
  return (
    <Page title={t("title")}>
      {!open && (
        <Card title={t("openTitle")} intro={t("closedNow")}>
          <OpenDrawerForm />
        </Card>
      )}
      {open && !mine && (
        <Card>
          <p>{t("othersDrawer", { name: open.openedByName })}</p>
        </Card>
      )}
      {open && mine && (
        <Card>
          <div className="flex flex-wrap items-center gap-3">
            <div className="mr-auto">
              <h2 className="text-xl font-bold text-success">{t("isOpen")}</h2>
              <p>{t("openedBy", { name: open.openedByName, when: formatDateTime(open.openedAt, locale) })}</p>
              {/* No running cash total here, so the count stays honest (PRD ACC-03). */}
              <p className="text-muted">{[t("started", { amount: formatMoney(open.openingCash, locale) }), t("bills", { count: bills })].join(", ")}</p>
              {open.note && <p className="text-muted">{open.note}</p>}
            </div>
            {takesMoney(actor) && (
              <Link href="/pos" className={buttonVariants()}>
                {t("goSell")}
              </Link>
            )}
            <MoveCash direction="in" />
            <MoveCash direction="out" />
            <CountDrawer />
          </div>
          {moves.length > 0 && (
            <ul className="border-t border-line">
              {moves.map((m) => (
                <li key={m.id} className="flex items-center justify-between gap-4 border-b border-line py-2.5 last:border-b-0">
                  <span>
                    {m.reason}
                    <span className="block text-sm text-muted">{`${formatTime(m.at, locale)}, ${m.actorName}`}</span>
                  </span>
                  <strong className="tabular-nums">{`${m.direction === "in" ? "+" : "−"}${formatMoney(m.amount, locale)}`}</strong>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}
      <Card title={t("past")}>
        {past.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-max border-separate border-spacing-0">
              <thead>
                <tr className="text-left text-muted [&>th]:border-b [&>th]:border-line [&>th]:py-2.5 [&>th]:pr-4 [&>th]:font-medium">
                  <th scope="col">{t("day")}</th>
                  <th scope="col">{t("who")}</th>
                  <th scope="col" className="text-right">
                    {t("counted")}
                  </th>
                  <th scope="col">{t("difference")}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {past.map((s) => (
                  <tr key={s.id} className="[&>td]:border-b [&>td]:border-line [&>td]:py-2.5 [&>td]:pr-4 last:[&>td]:border-b-0">
                    <td className="tabular-nums">{formatDateTime(s.openedAt, locale)}</td>
                    <td>{s.openedByName}</td>
                    <td className="text-right font-semibold tabular-nums">{formatMoney(s.countedCash!, locale)}</td>
                    <td>
                      <Difference amount={toPoisha(s.countedCash!) - toPoisha(s.expectedCash!)} />
                    </td>
                    <td className="text-right">
                      <Link href={`/cash/${s.id}`} aria-label={t("openName", { date: formatDate(s.openedAt, locale) })} className={buttonVariants()}>
                        {t("view")}
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-muted">{t("pastEmpty")}</p>
        )}
        <Pager page={page} pages={pages} href={(p) => `/cash?page=${p}`} />
      </Card>
    </Page>
  );
}
