"use client";

import { Camera } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { ErrorAlert } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { addBillPhoto, closeOrder, removeBillPhoto, undoDelivery } from "@/modules/purchasing/purchase.actions";
import type { ErrorKey, Result } from "@/modules/system/result";

type Confirm = { open: string; title: string; body: string; action: () => Promise<Result>; label?: string };

/** One button that explains what will change before it does it. */
function ConfirmButton({ open: text, title, body, action, label }: Confirm) {
  const tf = useTranslations("form");
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<ErrorKey | null>(null);
  const [busy, start] = useTransition();
  return (
    <>
      <Button
        variant="danger"
        aria-label={label}
        onClick={() => {
          setError(null);
          setOpen(true);
        }}
      >
        {text}
      </Button>
      <Dialog open={open} onClose={() => setOpen(false)} title={title}>
        <div className="flex flex-col gap-4">
          <p>{body}</p>
          <ErrorAlert error={error} />
          <div className="flex justify-end gap-2.5">
            <Button onClick={() => setOpen(false)}>{tf("cancel")}</Button>
            <Button
              variant="danger"
              disabled={busy}
              onClick={() =>
                start(async () => {
                  try {
                    const result = await action();
                    if (result.ok) setOpen(false);
                    else setError(result.error);
                  } catch {
                    setError("network");
                  }
                })
              }
            >
              {text}
            </Button>
          </div>
        </div>
      </Dialog>
    </>
  );
}

export function UndoDelivery({ receiptId, pairs }: { receiptId: string; pairs: number }) {
  const t = useTranslations("purchase");
  return <ConfirmButton open={t("undo")} title={t("undoTitle")} body={t("undoBody", { pairs })} action={() => undoDelivery(receiptId)} />;
}

export function CloseRest({ purchaseId, pairs }: { purchaseId: string; pairs: number }) {
  const t = useTranslations("purchase");
  return <ConfirmButton open={t("closeRest")} title={t("closeTitle")} body={t("closeBody", { pairs })} action={() => closeOrder(purchaseId)} />;
}

export function BillPhoto({ purchaseId, photo, edits }: { purchaseId: string; photo: string | null; edits: boolean }) {
  const t = useTranslations("purchase");
  const [error, setError] = useState<ErrorKey | null>(null);
  const [busy, start] = useTransition();
  const run = (work: () => Promise<Result>) =>
    start(async () => {
      setError(null);
      try {
        const result = await work();
        if (!result.ok) setError(result.error);
      } catch {
        setError("network");
      }
    });
  return (
    <>
      {photo ? (
        <a href={`/photos/${photo}.webp`} target="_blank" rel="noreferrer" aria-label={t("openBill")} className="block overflow-hidden rounded-control bg-stage">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`/photos/${photo}-small.webp`} alt="" className="mx-auto max-h-72 object-contain" />
        </a>
      ) : (
        <p className="text-muted">{t("noBill")}</p>
      )}
      <ErrorAlert error={error} />
      {edits && (
        <div className="flex flex-wrap gap-2.5">
          <label className={buttonVariants({ className: "cursor-pointer has-focus-visible:outline-3 has-focus-visible:outline-info" })}>
            <Camera size={19} aria-hidden />
            {t(photo ? "changeBill" : "addBill")}
            <input
              type="file"
              accept="image/*"
              className="sr-only"
              disabled={busy}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (!file) return;
                const form = new FormData();
                form.set("photo", file);
                run(() => addBillPhoto(purchaseId, form));
              }}
            />
          </label>
          {photo && (
            <Button variant="danger" disabled={busy} onClick={() => run(() => removeBillPhoto(purchaseId))}>
              {t("removeBill")}
            </Button>
          )}
        </div>
      )}
    </>
  );
}
