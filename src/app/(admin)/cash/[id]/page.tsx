import { getLocale, getTranslations } from "next-intl/server";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { NoAccess, Page } from "@/components/layout/page";
import { Card } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { db } from "@/lib/db";
import { formatDate, formatDateTime, formatNumber, formatTime } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { fromPoisha, toPoisha } from "@/lib/poisha";
import { can } from "@/modules/access/permissions";
import { requireActor } from "@/modules/access/session";
import { NOTES } from "@/modules/cash/notes";
import { usesDrawer } from "@/modules/selling/access";
import { DifferenceForm, PrintPage } from "../cash-forms";
import { Difference } from "../difference";

export default async function DrawerPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireActor();
  if (!usesDrawer(actor)) return <NoAccess />;
  const { id } = await params;
  const shift = await db.shift.findUnique({ where: { id }, include: { cash: { orderBy: { at: "asc" } } } });
  if (!shift) notFound();
  if (!can(actor, "shift.all") && shift.openedById !== actor.id) return <NoAccess />;
  // While it is open there is nothing to show yet.
  if (!shift.closedAt) redirect("/cash");
  const [t, tm, locale, methods, bills, voids] = await Promise.all([
    getTranslations("cash"),
    getTranslations("method"),
    getLocale(),
    db.salePayment.groupBy({ by: ["method"], where: { sale: { shiftId: id, status: "completed" } }, _sum: { amount: true } }),
    db.sale.count({ where: { shiftId: id, status: "completed" } }),
    db.sale.count({ where: { shiftId: id, status: "void" } }),
  ]);
  const counted = toPoisha(shift.countedCash!);
  const expected = toPoisha(shift.expectedCash!);
  const moved = (direction: "in" | "out") => shift.cash.filter((m) => m.direction === direction).reduce((sum, m) => sum + toPoisha(m.amount), 0);
  const [cashIn, cashOut] = [moved("in"), moved("out")];
  // Taken from the saved total, so a bill voided later does not change what was counted that day.
  const cashSales = expected - toPoisha(shift.openingCash) - cashIn + cashOut;
  const money = (poisha: number) => formatMoney(fromPoisha(poisha), locale);
  const notes = (shift.notes ?? {}) as Record<string, number>;
  const row = "flex justify-between gap-4";
  return (
    <Page
      title={t("shiftOf", { date: formatDate(shift.openedAt, locale) })}
      intro={t("openedBy", { name: shift.openedByName, when: formatDateTime(shift.openedAt, locale) })}
      actions={
        <>
          <Link href="/cash" className={buttonVariants({ className: "print:hidden" })}>
            {t("title")}
          </Link>
          <PrintPage />
        </>
      }
    >
      <p className="-mt-3 text-muted">{t("closedBy", { name: shift.closedByName ?? "", when: formatDateTime(shift.closedAt, locale) })}</p>
      {shift.changedAfter && <p className="font-semibold text-warning">{t("changed")}</p>}
      <div className="grid items-start gap-4.5 lg:grid-cols-2">
        <Card>
          <dl className="flex flex-col gap-2 text-lg tabular-nums">
            <div className={row}>
              <dt>{t("opening")}</dt>
              <dd>{formatMoney(shift.openingCash, locale)}</dd>
            </div>
            <div className={row}>
              <dt>{t("cashSales")}</dt>
              <dd>{money(cashSales)}</dd>
            </div>
            {cashIn > 0 && (
              <div className={row}>
                <dt>{t("cashIn")}</dt>
                <dd>{money(cashIn)}</dd>
              </div>
            )}
            {cashOut > 0 && (
              <div className={row}>
                <dt>{t("cashOut")}</dt>
                <dd>{`−${money(cashOut)}`}</dd>
              </div>
            )}
            <div className={`${row} border-t border-line pt-2 font-semibold`}>
              <dt>{t("expected")}</dt>
              <dd>{money(expected)}</dd>
            </div>
            <div className={`${row} text-2xl font-bold`}>
              <dt>{t("counted")}</dt>
              <dd>{money(counted)}</dd>
            </div>
          </dl>
          <p className="text-xl">
            <Difference amount={counted - expected} />
          </p>
          {shift.differenceNote && <p>{shift.differenceNote}</p>}
          {counted !== expected && !shift.differenceNote && <DifferenceForm shiftId={id} />}
        </Card>
        <Card title={t("byMethod")}>
          <dl className="flex flex-col gap-2 tabular-nums">
            {methods.map((m) => (
              <div key={m.method} className={row}>
                <dt>{tm(m.method)}</dt>
                <dd className="font-semibold">{formatMoney(m._sum.amount ?? 0, locale)}</dd>
              </div>
            ))}
            <div className={`${row} border-t border-line pt-2 font-bold`}>
              <dt>{[t("total"), t("bills", { count: bills })].join(", ")}</dt>
              <dd>{money(methods.reduce((sum, m) => sum + toPoisha(m._sum.amount ?? "0"), 0))}</dd>
            </div>
            {voids > 0 && (
              <div className={`${row} text-muted`}>
                <dt>{t("voids")}</dt>
                <dd>{formatNumber(voids, locale)}</dd>
              </div>
            )}
          </dl>
          <h3 className="border-t border-line pt-4 text-lg font-bold">{t("notes")}</h3>
          <ul className="grid grid-cols-2 gap-x-8 gap-y-1 tabular-nums">
            {NOTES.filter((note) => notes[note]).map((note) => (
              <li key={note} className={row}>
                <span>{`${formatNumber(note, locale)} × ${formatNumber(notes[note], locale)}`}</span>
                <span>{formatMoney(note * notes[note], locale)}</span>
              </li>
            ))}
          </ul>
        </Card>
        {shift.cash.length > 0 && (
          <Card title={t("moves")}>
            <ul>
              {shift.cash.map((m) => (
                <li key={m.id} className={`${row} border-t border-line py-2 first:border-t-0`}>
                  <span>
                    {m.reason}
                    <span className="block text-sm text-muted">{`${formatTime(m.at, locale)}, ${m.actorName}`}</span>
                  </span>
                  <strong className="tabular-nums">{`${m.direction === "in" ? "+" : "−"}${formatMoney(m.amount, locale)}`}</strong>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </div>
    </Page>
  );
}
