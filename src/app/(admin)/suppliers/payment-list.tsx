import { getLocale, getTranslations } from "next-intl/server";
import { DeleteButton } from "@/components/data-list/delete-button";
import type { Supplier, SupplierPayment } from "@/generated/prisma/client";
import { dayOf, formatDate } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { PaymentButton } from "./payment-dialog";

type Row = SupplierPayment & { purchase?: { number: string } | null };

/** Payments of a supplier or of one purchase. Only the Admin gets the buttons (PRD ADM-01). */
export async function PaymentList({ payments, supplier, isAdmin }: { payments: Row[]; supplier: Supplier; isAdmin: boolean }) {
  const [t, tm, locale] = await Promise.all([getTranslations("suppliers"), getTranslations("method"), getLocale()]);
  if (!payments.length) return <p className="text-muted">{t("paymentsEmpty")}</p>;
  const today = dayOf(new Date());
  return (
    <ul className="-my-2">
      {payments.map((p) => (
        <li key={p.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line py-3 first:border-t-0">
          <div className="mr-auto min-w-52">
            <p>
              <strong className="text-lg tabular-nums">{formatMoney(p.amount, locale)}</strong> {tm(p.method)}
              {p.purchase && <span className="text-muted"> {t("forPurchase", { number: p.purchase.number })}</span>}
            </p>
            <p className="text-sm text-muted">
              {formatDate(p.date, locale)} {t("by", { name: p.actorName })}
              {p.reference && <span className="block">{p.reference}</span>}
              {p.note && <span className="block">{p.note}</span>}
            </p>
          </div>
          {isAdmin && (
            <div className="flex gap-2">
              <PaymentButton
                supplier={{ id: supplier.id, name: supplier.name }}
                purchaseId={p.purchaseId}
                today={today}
                old={{
                  id: p.id,
                  date: dayOf(p.date),
                  amount: p.amount.toString(),
                  method: p.method,
                  reference: p.reference ?? "",
                  note: p.note ?? "",
                }}
              />
              <DeleteButton entity="supplierPayment" id={p.id} name={formatMoney(p.amount, locale)} />
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}
