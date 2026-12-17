import { Plus } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import Link from "next/link";
import { notFound } from "next/navigation";
import { NoAccess, Page } from "@/components/layout/page";
import { Pager } from "@/components/layout/pager";
import { Card } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import type { SupplierEntry } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { dayOf, formatDate, formatDateTime } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { pageWindow, readSearch, type ListSearch } from "@/lib/paging";
import { can } from "@/modules/access/permissions";
import { requireActor } from "@/modules/access/session";
import { buys, pays, seesDue, seesPurchases, seesSuppliers } from "@/modules/purchasing/access";
import { fromPoisha, toPoisha } from "@/modules/purchasing/math";
import type { Method } from "@/modules/purchasing/methods";
import { PurchaseStatus } from "../../purchases/status";
import { Due } from "../due";
import { PaymentButton } from "../payment-dialog";
import { PaymentList } from "../payment-list";
import { SupplierButton } from "../supplier-dialog";

export default async function SupplierPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: ListSearch }) {
  const actor = await requireActor();
  if (!seesSuppliers(actor)) return <NoAccess />;
  const { id } = await params;
  const supplier = await db.supplier.findUnique({ where: { id, deletedAt: null } });
  if (!supplier) notFound();
  const showDue = seesDue(actor);
  const [t, tm, locale, search] = await Promise.all([
    getTranslations("suppliers"),
    getTranslations("method"),
    getLocale(),
    readSearch(searchParams),
  ]);
  const where = { supplierId: id };
  const count = showDue ? await db.supplierEntry.count({ where }) : 0;
  const { page, pages, skip, take } = pageWindow(search.page, count);
  const [sum, opening, entries, payments, purchases] = await Promise.all([
    db.supplierEntry.aggregate({ where, _sum: { amount: true } }),
    db.supplierEntry.aggregate({ where: { supplierId: id, refId: id }, _sum: { amount: true } }),
    showDue ? db.supplierEntry.findMany({ where, orderBy: { id: "desc" }, skip, take }) : [],
    showDue
      ? db.supplierPayment.findMany({
          where: { supplierId: id, deletedAt: null },
          orderBy: [{ date: "desc" }, { createdAt: "desc" }],
          take: 50,
          include: { purchase: { select: { number: true } } },
        })
      : [],
    db.purchase.findMany({ where: { supplierId: id, deletedAt: null }, orderBy: [{ date: "desc" }, { createdAt: "desc" }], take: 20 }),
  ]);
  const due = toPoisha(sum._sum.amount ?? "0");
  // The balance after each line: everything up to and including it.
  const newer = entries.length
    ? await db.supplierEntry.aggregate({ where: { supplierId: id, id: { gt: entries[0].id } }, _sum: { amount: true } })
    : null;
  const top = due - toPoisha(newer?._sum.amount ?? "0");
  const ledger = entries.map((entry, i) => ({
    entry,
    balance: entries.slice(0, i).reduce((balance, e) => balance - toPoisha(e.amount), top),
  }));
  const nameOfEntry = (e: SupplierEntry) => {
    const label = e.refLabel ?? "";
    if (e.type === "opening") return t("entryOpening");
    if (e.type === "purchase") return t("entryPurchase", { label });
    if (e.type === "return") return t("entryReturn", { label });
    return t("entryPayment", { label: tm(label as Method) });
  };

  return (
    <Page
      title={supplier.name}
      intro={[supplier.contact, supplier.phone, supplier.address].filter(Boolean).join(", ") || undefined}
      actions={
        <>
          {can(actor, "suppliers.manage") && (
            <SupplierButton
              seesDue={showDue}
              supplier={{
                id,
                name: supplier.name,
                contact: supplier.contact ?? "",
                phone: supplier.phone ?? "",
                address: supplier.address ?? "",
                note: supplier.note ?? "",
                ...(showDue && { openingDue: opening._sum.amount?.isZero() === false ? opening._sum.amount.toString() : "" }),
              }}
            />
          )}
          {buys(actor) && (
            <Link href={`/purchases/new?supplier=${id}`} className={buttonVariants()}>
              <Plus size={19} aria-hidden />
              {t("newPurchase")}
            </Link>
          )}
          {pays(actor) && (
            <PaymentButton supplier={{ id, name: supplier.name }} due={due > 0 ? fromPoisha(due) : undefined} today={dayOf(new Date())} />
          )}
        </>
      }
    >
      {showDue && (
        <p className="rounded-card bg-surface px-5 py-4 text-lg sm:px-6">
          {due > 0 && `${t("due")} `}
          <Due amount={due} className="text-2xl" />
        </p>
      )}
      {supplier.note && <p className="whitespace-pre-line text-muted">{supplier.note}</p>}
      <div className="grid items-start gap-4.5 xl:grid-cols-[1.4fr_1fr]">
        {showDue && (
          <Card title={t("ledger")}>
            {ledger.length ? (
              <div className="overflow-x-auto">
                <table className="w-full border-separate border-spacing-0">
                  <thead>
                    <tr className="text-left text-muted [&>th]:pr-3 [&>th]:pb-2 [&>th]:font-medium">
                      <th scope="col">{t("what")}</th>
                      <th scope="col" className="text-right">
                        {t("change")}
                      </th>
                      <th scope="col" className="text-right">
                        {t("balance")}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {ledger.map(({ entry, balance }) => (
                      <tr key={entry.id} className="[&>td]:border-t [&>td]:border-line [&>td]:py-2.5 [&>td]:pr-3">
                        <td>
                          <span className="font-semibold">{nameOfEntry(entry)}</span>
                          {entry.correction && <span className="text-muted"> {t("corrected")}</span>}
                          <span className="block text-sm text-muted">
                            {formatDateTime(entry.at, locale)} {t("by", { name: entry.actorName })}
                          </span>
                        </td>
                        <td className="text-right whitespace-nowrap tabular-nums">
                          {entry.amount.isPositive() && "+"}
                          {formatMoney(entry.amount, locale)}
                        </td>
                        <td className="text-right font-semibold whitespace-nowrap tabular-nums">{formatMoney(fromPoisha(balance), locale)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-muted">{t("ledgerEmpty")}</p>
            )}
            <Pager page={page} pages={pages} href={(p) => `/suppliers/${id}?page=${p}`} />
          </Card>
        )}
        <div className="flex flex-col gap-4.5">
          {purchases.length > 0 && (
            <Card title={t("purchases")}>
              <ul className="-my-2">
                {purchases.map((p) => (
                  <li key={p.id} className="flex min-h-15 items-center gap-4 border-t border-line py-2 first:border-t-0">
                    <span className="mr-auto">
                      {seesPurchases(actor) ? (
                        <Link href={`/purchases/${p.id}`} className="font-semibold text-primary underline">
                          {p.number}
                        </Link>
                      ) : (
                        <span className="font-semibold">{p.number}</span>
                      )}
                      <span className="block text-sm text-muted">{formatDate(p.date, locale)}</span>
                    </span>
                    <PurchaseStatus purchase={p} />
                    {showDue && <strong className="tabular-nums">{formatMoney(p.total, locale)}</strong>}
                  </li>
                ))}
              </ul>
            </Card>
          )}
          {showDue && (
            <Card title={t("payments")}>
              <PaymentList payments={payments} supplier={supplier} isAdmin={actor.isAdmin && pays(actor)} />
            </Card>
          )}
        </div>
      </div>
    </Page>
  );
}
