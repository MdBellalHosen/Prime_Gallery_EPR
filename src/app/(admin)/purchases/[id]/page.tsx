import { PackageCheck, Printer, Undo2 } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DeleteButton } from "@/components/data-list/delete-button";
import { NoAccess, Page } from "@/components/layout/page";
import { Card } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { db } from "@/lib/db";
import { dayOf, formatDate, formatDateTime } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { can } from "@/modules/access/permissions";
import { requireActor } from "@/modules/access/session";
import { buys, editsPurchase, pays, receives, sendsBack, seesDue, seesPurchases, seesSuppliers } from "@/modules/purchasing/access";
import { dues } from "@/modules/purchasing/ledger";
import { fromPoisha, toPoisha } from "@/modules/purchasing/math";
import { billOf } from "@/modules/purchasing/sync";
import { loadPurchase } from "@/modules/purchasing/view";
import { Due } from "../../suppliers/due";
import { PaymentButton } from "../../suppliers/payment-dialog";
import { PaymentList } from "../../suppliers/payment-list";
import { PurchaseStatus } from "../status";
import { LineTable } from "./line-table";
import { BillPhoto, CloseRest, UndoDelivery } from "./purchase-buttons";
import { ShoeHeading } from "./shoe-heading";

export default async function PurchasePage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireActor();
  if (!seesPurchases(actor)) return <NoAccess />;
  const purchase = await loadPurchase((await params).id);
  if (!purchase) notFound();
  const [t, ts, locale] = await Promise.all([getTranslations("purchase"), getTranslations("suppliers"), getLocale()]);
  const seesCost = can(actor, "cost.view");
  const { id, supplier, shoes } = purchase;
  const left = purchase.pairs - purchase.receivedPairs;
  const bill = billOf(purchase);
  const money = (poisha: number) => formatMoney(fromPoisha(poisha), locale);
  const sum = (rows: { amount: { toString(): string } }[]) => rows.reduce((total, r) => total + toPoisha(r.amount), 0);
  const received = purchase.lines.map((l) => ({
    unitCost: toPoisha(l.unitCost),
    pairs: purchase.receipts.filter((r) => !r.undoneAt).flatMap((r) => r.lines).reduce((x, r) => x + (r.purchaseLineId === l.id ? r.pairs : 0), 0),
  }));
  const billed = purchase.receivedPairs ? bill.billed(received) : 0;
  const paid = sum(purchase.payments);
  const returned = sum(purchase.returns);
  const [due] = seesDue(actor) ? [(await dues(db, [supplier.id])).get(supplier.id) ?? 0] : [null];
  const open = billed - paid - returned;
  const rows: [string, string][] = [
    [t("subtotal"), money(bill.subtotal)],
    ...(purchase.discount.isZero() ? [] : [[t("discount"), `−${formatMoney(purchase.discount, locale)}`] as [string, string]]),
    ...(purchase.vat.isZero() ? [] : [[t("vat"), formatMoney(purchase.vat, locale)] as [string, string]]),
    ...(purchase.transport.isZero() || !purchase.transportInBill ? [] : [[t("transport"), formatMoney(purchase.transport, locale)] as [string, string]]),
  ];

  return (
    <Page
      title={purchase.number}
      intro={[supplier.name, formatDate(purchase.date, locale), purchase.reference].filter(Boolean).join(", ")}
      actions={
        <>
          {sendsBack(actor) && purchase.receivedPairs > 0 && (
            <Link href={`/purchases/${id}/return`} className={buttonVariants()}>
              <Undo2 size={19} aria-hidden />
              {t("return")}
            </Link>
          )}
          {buys(actor) && left > 0 && purchase.receivedPairs > 0 && <CloseRest purchaseId={id} pairs={left} />}
          {editsPurchase(actor, purchase) && (
            <Link href={`/purchases/${id}/edit`} className={buttonVariants()}>
              {t("edit")}
            </Link>
          )}
          {actor.isAdmin && <DeleteButton entity="purchase" id={id} name={purchase.number} goTo="/purchases" />}
          {receives(actor) && left > 0 && (
            <Link href={`/purchases/${id}/receive`} className={buttonVariants({ variant: "accent" })}>
              <PackageCheck size={20} aria-hidden />
              {t("receiveButton", { pairs: left })}
            </Link>
          )}
        </>
      }
    >
      <p className="text-lg">
        <PurchaseStatus purchase={purchase} />
        {buys(actor) && !editsPurchase(actor, purchase) && <span className="block text-base text-muted">{t("locked")}</span>}
      </p>
      <div className="grid items-start gap-4.5 xl:grid-cols-[1.5fr_1fr]">
        <div className="flex min-w-0 flex-col gap-4.5">
          {shoes.map((shoe) => {
            const [line] = Object.values(shoe.boxes);
            return (
              <Card key={shoe.key}>
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <ShoeHeading shoe={shoe} />
                  {seesCost && (
                    <p className="text-right tabular-nums">
                      <span className="text-muted">{t("unitCost")}</span> <strong>{formatMoney(line.unitCost, locale)}</strong>
                      <span className="block text-sm text-muted">{t("landed", { cost: money(bill.landed(toPoisha(line.unitCost))) })}</span>
                    </p>
                  )}
                </div>
                <LineTable shoe={shoe} />
              </Card>
            );
          })}
          {purchase.receipts.length > 0 && (
            <Card title={t("deliveries")}>
              <ul className="-my-2">
                {purchase.receipts.map((r) => {
                  const pairs = r.lines.reduce((x, l) => x + l.pairs, 0);
                  return (
                    <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-line py-3 first:border-t-0">
                      <span className="mr-auto min-w-52">
                        <span className={r.undoneAt ? "text-muted line-through" : "font-semibold"}>{t("deliveryOf", { pairs, name: r.actorName })}</span>
                        <span className="block text-sm text-muted">{formatDateTime(r.at, locale)}</span>
                        {r.undoneAt && <span className="block text-sm text-muted">{t("undone", { name: r.undoneBy ?? "" })}</span>}
                      </span>
                      {!r.undoneAt && (
                        <Link href={`/purchases/${id}/labels?delivery=${r.id}`} className={buttonVariants()}>
                          <Printer size={18} aria-hidden />
                          {t("labels")}
                        </Link>
                      )}
                      {!r.undoneAt && actor.isAdmin && <UndoDelivery receiptId={r.id} pairs={pairs} />}
                    </li>
                  );
                })}
              </ul>
            </Card>
          )}
          {purchase.returns.length > 0 && (
            <Card title={t("returns")}>
              <ul className="-my-2">
                {purchase.returns.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line py-3 first:border-t-0">
                    <span className="mr-auto min-w-52">
                      <strong className="tabular-nums">{r.number}</strong>{" "}
                      {t("returnOf", { pairs: r.lines.reduce((x, l) => x + l.pairs, 0), reason: r.reason })}
                      <span className="block text-sm text-muted">
                        {formatDate(r.date, locale)} {ts("by", { name: r.actorName })}
                      </span>
                    </span>
                    {seesCost && <strong className="tabular-nums">{formatMoney(r.amount, locale)}</strong>}
                    {actor.isAdmin && <DeleteButton entity="supplierReturn" id={r.id} name={r.number} />}
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
        <div className="flex min-w-0 flex-col gap-4.5">
          {seesCost && (
            <Card title={t("bill")}>
              <dl className="flex flex-col gap-1.5 tabular-nums [&>div]:flex [&>div]:items-baseline [&>div]:justify-between [&>div]:gap-4 [&_dt]:text-muted">
                {rows.map(([name, value]) => (
                  <div key={name}>
                    <dt>{name}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
                <div className="font-bold">
                  <dt>{t("total")}</dt>
                  <dd className="text-2xl">{money(bill.total)}</dd>
                </div>
                {!purchase.transport.isZero() && !purchase.transportInBill && (
                  <div>
                    <dt>{t("transport")}</dt>
                    <dd>{formatMoney(purchase.transport, locale)}</dd>
                  </div>
                )}
              </dl>
              {!purchase.transport.isZero() && !purchase.transportInBill && <p className="-mt-2 text-sm text-muted">{t("transportOwn")}</p>}
              <dl className="flex flex-col gap-1.5 border-t border-line pt-4 tabular-nums [&>div]:flex [&>div]:items-baseline [&>div]:justify-between [&>div]:gap-4 [&_dt]:text-muted">
                <div>
                  <dt>{t("paidSoFar")}</dt>
                  <dd>{money(paid)}</dd>
                </div>
                {returned > 0 && (
                  <div>
                    <dt>{t("returned")}</dt>
                    <dd>{money(returned)}</dd>
                  </div>
                )}
                <div>
                  <dt>{t("dueNow")}</dt>
                  <dd>
                    <Due amount={open} />
                  </dd>
                </div>
                {due !== null && (
                  <div>
                    <dt>{t("supplierDue", { name: supplier.name })}</dt>
                    <dd>
                      <Due amount={due} />
                    </dd>
                  </div>
                )}
              </dl>
              <div className="flex flex-wrap gap-2.5">
                {pays(actor) && (
                  <PaymentButton
                    supplier={{ id: supplier.id, name: supplier.name }}
                    purchaseId={id}
                    due={open > 0 ? fromPoisha(open) : undefined}
                    today={dayOf(new Date())}
                  />
                )}
                {seesSuppliers(actor) && (
                  <Link href={`/suppliers/${supplier.id}`} className={buttonVariants()}>
                    {ts("ledger")}
                  </Link>
                )}
              </div>
            </Card>
          )}
          {seesCost && purchase.payments.length > 0 && (
            <Card title={ts("payments")}>
              <PaymentList payments={purchase.payments} supplier={supplier} isAdmin={actor.isAdmin} />
            </Card>
          )}
          {seesCost && (
            <Card title={t("billPhoto")}>
              <BillPhoto purchaseId={id} photo={purchase.billPhoto} edits={buys(actor)} />
            </Card>
          )}
          {purchase.note && (
            <Card title={t("note")}>
              <p className="whitespace-pre-line">{purchase.note}</p>
            </Card>
          )}
          <p className="px-1 text-sm text-muted">
            {[t("by", { name: purchase.actorName }), formatDateTime(purchase.createdAt, locale)].join(", ")}
          </p>
        </div>
      </div>
    </Page>
  );
}
