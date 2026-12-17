"use client";

import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { ErrorAlert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { TextField } from "@/components/ui/field";
import type { ErrorKey } from "@/modules/system/result";
import { emptyTrash, restoreTrash } from "@/modules/system/trash.actions";

export function RestoreButton({ batchId, rowId, label, name }: { batchId: string; rowId?: string; label: string; name?: string }) {
  const [error, setError] = useState<ErrorKey | null>(null);
  const [busy, start] = useTransition();
  return (
    <div className="flex items-center gap-3">
      <ErrorAlert error={error} />
      <Button
        aria-label={name}
        disabled={busy}
        onClick={() =>
          start(async () => {
            try {
              const result = await restoreTrash(batchId, rowId);
              setError(result.ok ? null : result.error);
            } catch {
              setError("network");
            }
          })
        }
      >
        {label}
      </Button>
    </div>
  );
}

export function EmptyTrashButton() {
  const t = useTranslations("trash");
  const tf = useTranslations("form");
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<ErrorKey | null>(null);
  const [busy, start] = useTransition();
  const close = () => {
    setOpen(false);
    setError(null);
  };
  return (
    <>
      <Button variant="danger" onClick={() => setOpen(true)}>
        {t("emptyTrash")}
      </Button>
      <Dialog open={open} onClose={close} title={t("emptyTitle")}>
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            const password = String(new FormData(e.currentTarget).get("password"));
            start(async () => {
              try {
                const result = await emptyTrash(password);
                if (result.ok) close();
                else setError(result.error);
              } catch {
                setError("network");
              }
            });
          }}
        >
          <p>{t("emptyWarning")}</p>
          <TextField label={t("emptyPassword")} name="password" type="password" autoComplete="current-password" required />
          <ErrorAlert error={error} />
          <div className="flex justify-end gap-2.5">
            <Button onClick={close}>{tf("cancel")}</Button>
            <Button type="submit" variant="danger" disabled={busy}>
              {t("emptyConfirm")}
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}
