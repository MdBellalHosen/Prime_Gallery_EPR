"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { MoneyField } from "@/components/money-field";
import { ErrorAlert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { SelectField, TextField } from "@/components/ui/field";
import { formatMoney } from "@/lib/money";
import { PAYMENT_METHODS, type Method } from "@/modules/purchasing/methods";
import { payment } from "@/modules/purchasing/suppliers.actions";
import type { ErrorKey } from "@/modules/system/result";

type Payment = { id: string; date: string; amount: string; method: Method; reference: string; note: string };
type Props = {
  supplier: { id: string; name: string };
  purchaseId?: string | null;
  /** What is due now, to pay it with one press. */
  due?: string;
  today: string;
  /** Edits this payment instead of adding one. */
  old?: Payment;
};

export function PaymentButton({ supplier, purchaseId, due, today, old }: Props) {
  const t = useTranslations("suppliers");
  const tl = useTranslations("list");
  const tf = useTranslations("form");
  const tm = useTranslations("method");
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState(old?.amount ?? "");
  const [error, setError] = useState<ErrorKey | null>(null);
  const [fields, setFields] = useState<Record<string, ErrorKey>>({});
  const [busy, start] = useTransition();

  function show() {
    setAmount(old?.amount ?? "");
    setError(null);
    setFields({});
    setOpen(true);
  }

  function submit(form: FormData) {
    const text = (name: string) => String(form.get(name) ?? "");
    setError(null);
    setFields({});
    start(async () => {
      try {
        const result = await payment(old?.id ?? null, {
          supplierId: supplier.id,
          purchaseId: purchaseId ?? "",
          date: text("date"),
          amount,
          method: text("method") as Method,
          reference: text("reference"),
          note: text("note"),
        });
        if (result.ok) setOpen(false);
        else {
          setError(result.error);
          setFields(result.fields ?? {});
        }
      } catch {
        setError("network");
      }
    });
  }

  return (
    <>
      {old ? (
        <Button onClick={show}>{tl("edit")}</Button>
      ) : (
        <Button variant="primary" onClick={show}>
          {t("pay")}
        </Button>
      )}
      <Dialog open={open} onClose={() => setOpen(false)} title={old ? t("editPayment") : t("payTitle", { name: supplier.name })}>
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            submit(new FormData(e.currentTarget));
          }}
        >
          <MoneyField label={t("amount")} value={amount} onChange={(e) => setAmount(e.target.value)} error={fields.amount} required />
          {due && (
            <Button className="self-start" onClick={() => setAmount(due)}>
              {t("payAll", { amount: formatMoney(due, locale) })}
            </Button>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <SelectField label={t("method")} name="method" defaultValue={old?.method ?? "cash"}>
              {PAYMENT_METHODS.map((m) => (
                <option key={m} value={m}>
                  {tm(m)}
                </option>
              ))}
            </SelectField>
            <TextField label={t("date")} name="date" type="date" max={today} defaultValue={old?.date ?? today} error={fields.date} />
          </div>
          <TextField label={t("reference")} name="reference" defaultValue={old?.reference} autoComplete="off" />
          <TextField label={t("note")} name="note" defaultValue={old?.note} autoComplete="off" />
          <ErrorAlert error={error} />
          <div className="flex justify-end gap-2.5">
            <Button onClick={() => setOpen(false)}>{tf("cancel")}</Button>
            <Button type="submit" variant="accent" disabled={busy}>
              {t("savePayment")}
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}
