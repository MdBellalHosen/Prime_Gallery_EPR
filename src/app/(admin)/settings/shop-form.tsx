"use client";

import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { ErrorAlert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { SelectField, TextArea, TextField } from "@/components/ui/field";
import { saveShop, type ShopInput } from "@/modules/shop/settings.actions";
import type { ErrorKey } from "@/modules/system/result";

type Shop = Omit<ShopInput, "receiptLocale"> & { receiptLocale: string };

export function ShopForm({ shop }: { shop: Shop }) {
  const t = useTranslations("settings");
  const tf = useTranslations("form");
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
        const result = await saveShop({
          nameEn: text("nameEn"),
          nameBn: text("nameBn"),
          address: text("address"),
          phone: text("phone"),
          receiptFooter: text("receiptFooter"),
          receiptLocale: text("receiptLocale") as ShopInput["receiptLocale"],
          labelWidth: text("labelWidth"),
          labelHeight: text("labelHeight"),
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
      <TextField label={t("nameEn")} name="nameEn" defaultValue={shop.nameEn} error={fields.nameEn} required />
      <TextField label={t("nameBn")} name="nameBn" defaultValue={shop.nameBn} lang="bn" />
      <div className="sm:col-span-2">
        <TextArea label={t("address")} name="address" rows={2} defaultValue={shop.address} />
      </div>
      <TextField label={t("phone")} name="phone" type="tel" defaultValue={shop.phone} error={fields.phone} />
      <SelectField label={t("receiptLocale")} name="receiptLocale" defaultValue={shop.receiptLocale}>
        <option value="en">{t("english")}</option>
        <option value="bn">{t("bangla")}</option>
        <option value="both">{t("both")}</option>
      </SelectField>
      <div className="sm:col-span-2">
        <TextField label={t("receiptFooter")} name="receiptFooter" defaultValue={shop.receiptFooter} />
      </div>
      <div className="border-t border-line pt-4 sm:col-span-2">
        <h3 className="text-lg font-bold">{t("labelSize")}</h3>
        <p className="text-muted">{t("labelHint")}</p>
      </div>
      <TextField label={t("labelWidth")} name="labelWidth" inputMode="numeric" defaultValue={shop.labelWidth} error={fields.labelWidth} />
      <TextField label={t("labelHeight")} name="labelHeight" inputMode="numeric" defaultValue={shop.labelHeight} error={fields.labelHeight} />
      <div className="flex flex-col gap-3 sm:col-span-2">
        <ErrorAlert error={error} />
        <div className="flex items-center justify-end gap-4">
          <p role="status" className="font-semibold text-success">
            {saved && tf("saved")}
          </p>
          <Button type="submit" variant="accent" disabled={busy}>
            {tf("save")}
          </Button>
        </div>
      </div>
    </form>
  );
}
