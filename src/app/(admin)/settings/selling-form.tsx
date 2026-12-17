"use client";

import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { ErrorAlert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { SelectField, TextField } from "@/components/ui/field";
import { PAYMENT_METHODS, type Method } from "@/modules/purchasing/methods";
import { saveSelling, type SellSettings } from "@/modules/shop/settings.actions";
import type { ErrorKey } from "@/modules/system/result";

export function SellingForm({ settings }: { settings: SellSettings }) {
  const t = useTranslations("settings");
  const tf = useTranslations("form");
  const tm = useTranslations("method");
  const te = useTranslations("errors");
  const [mode, setMode] = useState(settings.vatMode);
  const [methods, setMethods] = useState<readonly Method[]>(settings.paymentMethods);
  const [error, setError] = useState<ErrorKey | null>(null);
  const [fields, setFields] = useState<Record<string, ErrorKey>>({});
  const [saved, setSaved] = useState(false);
  const [busy, start] = useTransition();

  function submit(form: FormData) {
    const text = (name: string) => String(form.get(name) ?? "");
    setError(null);
    setFields({});
    start(async () => {
      try {
        const result = await saveSelling({
          vatMode: mode,
          vatRate: mode === "off" ? "0" : text("vatRate"),
          vatNumber: mode === "off" ? settings.vatNumber : text("vatNumber"),
          holdMinutes: text("holdMinutes"),
          pairCheck: form.has("pairCheck"),
          autoPrint: form.has("autoPrint"),
          receiptPaper: text("receiptPaper") as SellSettings["receiptPaper"],
          paymentMethods: [...methods],
          referenceMethods: form.getAll("reference") as Method[],
        });
        setSaved(result.ok);
        if (!result.ok) {
          setError(result.error);
          setFields(result.fields ?? {});
        }
      } catch {
        setError("network");
      }
    });
  }

  return (
    <form
      noValidate
      className="grid gap-4 sm:grid-cols-2"
      onChange={() => setSaved(false)}
      onSubmit={(e) => {
        e.preventDefault();
        submit(new FormData(e.currentTarget));
      }}
    >
      <SelectField label={t("vatMode")} value={mode} hint={t("vatHint")} onChange={(e) => setMode(e.target.value as SellSettings["vatMode"])}>
        <option value="off">{t("vatOff")}</option>
        <option value="inside">{t("vatInside")}</option>
        <option value="top">{t("vatTop")}</option>
      </SelectField>
      {mode !== "off" ? (
        <div className="grid grid-cols-2 gap-4">
          <TextField label={t("vatRate")} name="vatRate" inputMode="decimal" defaultValue={settings.vatRate} error={fields.vatRate} autoComplete="off" />
          <TextField label={t("vatNumber")} name="vatNumber" defaultValue={settings.vatNumber} autoComplete="off" />
        </div>
      ) : (
        <div className="max-sm:hidden" />
      )}
      <fieldset className="sm:col-span-2">
        <legend className="mb-1 font-semibold">{t("methods")}</legend>
        <ul className="divide-y divide-line">
          {PAYMENT_METHODS.map((m) => {
            const on = methods.includes(m);
            return (
              <li key={m} className="flex flex-wrap items-center justify-between gap-x-6">
                <label className="flex min-h-11 items-center gap-3 font-semibold">
                  <input type="checkbox" checked={on} onChange={() => setMethods(on ? methods.filter((x) => x !== m) : [...methods, m])} />
                  {tm(m)}
                </label>
                {m !== "cash" && (
                  <label className="flex min-h-11 items-center gap-3 has-disabled:opacity-60">
                    <input type="checkbox" name="reference" value={m} aria-label={`${tm(m)}: ${t("needsReference")}`} defaultChecked={settings.referenceMethods.includes(m)} disabled={!on} />
                    {t("needsReference")}
                  </label>
                )}
              </li>
            );
          })}
        </ul>
        {fields.paymentMethods && <p className="font-medium text-danger">{te(fields.paymentMethods)}</p>}
      </fieldset>
      <TextField label={t("holdMinutes")} name="holdMinutes" inputMode="numeric" defaultValue={settings.holdMinutes} error={fields.holdMinutes} autoComplete="off" />
      <SelectField label={t("receiptPaper")} name="receiptPaper" defaultValue={settings.receiptPaper}>
        <option value="80">{t("paper80")}</option>
        <option value="58">{t("paper58")}</option>
        <option value="A5">{t("paperA5")}</option>
        <option value="A4">{t("paperA4")}</option>
      </SelectField>
      <label className="flex min-h-11 items-center gap-3 font-semibold">
        <input type="checkbox" name="pairCheck" defaultChecked={settings.pairCheck} />
        {t("pairCheck")}
      </label>
      <label className="flex min-h-11 items-center gap-3 font-semibold">
        <input type="checkbox" name="autoPrint" defaultChecked={settings.autoPrint} />
        {t("autoPrint")}
      </label>
      <div className="flex flex-col gap-3 sm:col-span-2">
        <ErrorAlert error={error} />
        <div className="flex items-center justify-end gap-4">
          <p role="status" className="font-semibold text-success">
            {saved && tf("saved")}
          </p>
          <Button type="submit" variant="primary" disabled={busy}>
            {t("saveSelling")}
          </Button>
        </div>
      </div>
    </form>
  );
}
