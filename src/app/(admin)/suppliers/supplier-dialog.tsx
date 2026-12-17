"use client";

import { Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { MoneyField } from "@/components/money-field";
import { ErrorAlert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { TextArea, TextField } from "@/components/ui/field";
import { saveSupplier } from "@/modules/purchasing/suppliers.actions";
import type { ErrorKey } from "@/modules/system/result";

export type SupplierValues = {
  id: string;
  name: string;
  contact: string;
  phone: string;
  address: string;
  note: string;
  /** Missing when the user may not see the due. */
  openingDue?: string;
};

export function SupplierButton({ supplier, seesDue }: { supplier?: SupplierValues; seesDue: boolean }) {
  const t = useTranslations("suppliers");
  const tl = useTranslations("list");
  const [open, setOpen] = useState(false);
  return (
    <>
      {supplier ? (
        <Button onClick={() => setOpen(true)} aria-label={tl("editName", { name: supplier.name })}>
          {tl("edit")}
        </Button>
      ) : (
        <Button variant="primary" onClick={() => setOpen(true)}>
          <Plus size={20} aria-hidden />
          {t("add")}
        </Button>
      )}
      {open && <SupplierDialog supplier={supplier} seesDue={seesDue} onClose={() => setOpen(false)} onSaved={() => setOpen(false)} />}
    </>
  );
}

type Props = { supplier?: SupplierValues; seesDue: boolean; onClose: () => void; onSaved: (id: string) => void };

export function SupplierDialog({ supplier, seesDue, onClose, onSaved }: Props) {
  const t = useTranslations("suppliers");
  const tl = useTranslations("list");
  const tf = useTranslations("form");
  const [error, setError] = useState<ErrorKey | null>(null);
  const [fields, setFields] = useState<Record<string, ErrorKey>>({});
  const [busy, start] = useTransition();

  function submit(form: FormData) {
    const text = (name: string) => String(form.get(name) ?? "");
    setError(null);
    setFields({});
    start(async () => {
      try {
        const result = await saveSupplier(supplier?.id ?? null, {
          name: text("name"),
          contact: text("contact"),
          phone: text("phone"),
          address: text("address"),
          note: text("note"),
          ...(seesDue && { openingDue: text("openingDue") }),
        });
        if (result.ok) onSaved(result.id);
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
    <Dialog open onClose={onClose} title={supplier ? tl("editName", { name: supplier.name }) : t("add")}>
      <form
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          // The purchase form can be around this dialog.
          e.stopPropagation();
          submit(new FormData(e.currentTarget));
        }}
      >
        <TextField label={t("name")} name="name" defaultValue={supplier?.name} error={fields.name} autoComplete="off" required />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label={t("contact")} name="contact" defaultValue={supplier?.contact} autoComplete="off" />
          <TextField
            label={t("phone")}
            name="phone"
            type="tel"
            inputMode="tel"
            defaultValue={supplier?.phone}
            error={fields.phone}
            autoComplete="off"
          />
        </div>
        <TextField label={t("address")} name="address" defaultValue={supplier?.address} autoComplete="off" />
        {seesDue && (
          <MoneyField
            label={t("openingDue")}
            name="openingDue"
            defaultValue={supplier?.openingDue}
            hint={t("openingHint")}
            error={fields.openingDue}
          />
        )}
        <TextArea label={t("note")} name="note" rows={2} defaultValue={supplier?.note} />
        <ErrorAlert error={error} />
        <div className="flex justify-end gap-2.5">
          <Button onClick={onClose}>{tf("cancel")}</Button>
          <Button type="submit" variant="accent" disabled={busy}>
            {supplier ? tf("save") : t("add")}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
