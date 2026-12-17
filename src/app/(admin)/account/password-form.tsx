"use client";

import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { ErrorAlert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { changePassword } from "@/modules/access/account.actions";
import type { ErrorKey } from "@/modules/system/result";

export function PasswordForm() {
  const t = useTranslations("account");
  const [error, setError] = useState<ErrorKey | null>(null);
  const [fields, setFields] = useState<Record<string, ErrorKey>>({});
  const [saved, setSaved] = useState(false);
  const [busy, start] = useTransition();

  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const data = new FormData(form);
        setError(null);
        setFields({});
        setSaved(false);
        start(async () => {
          try {
            const result = await changePassword({ current: String(data.get("current")), next: String(data.get("next")) });
            if (result.ok) {
              setSaved(true);
              form.reset();
            } else {
              setError(result.error);
              setFields(result.fields ?? {});
            }
          } catch {
            setError("network");
          }
        });
      }}
    >
      <TextField label={t("current")} name="current" type="password" autoComplete="current-password" error={fields.current} />
      <TextField label={t("next")} name="next" type="password" autoComplete="new-password" hint={t("nextHint")} error={fields.next} />
      <ErrorAlert error={error} />
      <div className="flex items-center justify-end gap-4">
        <p role="status" className="font-semibold text-success">
          {saved && t("saved")}
        </p>
        <Button type="submit" variant="accent" disabled={busy}>
          {t("changePassword")}
        </Button>
      </div>
    </form>
  );
}
