"use client";

import { Printer } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { useReceiptPrinter } from "@/components/receipt";
import { ErrorAlert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { TextField } from "@/components/ui/field";
import { countPrint, voidBill } from "@/modules/selling/pos.actions";
import type { ReceiptData } from "@/modules/selling/receipt";
import type { ReceiptShop } from "@/modules/selling/words";
import type { ErrorKey } from "@/modules/system/result";

export function PrintBill({ sale, shop }: { sale: ReceiptData; shop: ReceiptShop }) {
  const t = useTranslations("sales");
  const printer = useReceiptPrinter(shop);
  const again = sale.prints > 0;
  return (
    <>
      <Button
        variant="primary"
        onClick={() => {
          printer.print(sale, again);
          void countPrint(sale.id).catch(() => {});
        }}
      >
        <Printer size={19} aria-hidden />
        {t(again ? "printAgain" : "print")}
      </Button>
      {printer.node}
    </>
  );
}

export function VoidBill({ id, number, pairs, total, closed }: { id: string; number: string; pairs: number; total: string; closed: boolean }) {
  const t = useTranslations("sales");
  const tf = useTranslations("form");
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<ErrorKey | null>(null);
  const [fields, setFields] = useState<Record<string, ErrorKey>>({});
  const [busy, start] = useTransition();
  return (
    <>
      <Button
        variant="danger"
        onClick={() => {
          setError(null);
          setFields({});
          setOpen(true);
        }}
      >
        {t("voidBill")}
      </Button>
      <Dialog open={open} onClose={() => setOpen(false)} title={t("voidTitle", { number })}>
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            const reason = String(new FormData(e.currentTarget).get("reason"));
            setError(null);
            setFields({});
            start(async () => {
              try {
                const result = await voidBill(id, reason);
                if (result.ok) setOpen(false);
                else {
                  setError(result.error);
                  setFields(result.fields ?? {});
                }
              } catch {
                setError("network");
              }
            });
          }}
        >
          <p>{t("voidBody", { pairs, total })}</p>
          {closed && <p className="font-semibold text-warning">{t("voidClosed")}</p>}
          <TextField autoFocus label={t("reason")} name="reason" error={fields.reason} autoComplete="off" required />
          <ErrorAlert error={error} />
          <div className="flex justify-end gap-2.5">
            <Button onClick={() => setOpen(false)}>{tf("cancel")}</Button>
            <Button type="submit" variant="danger" disabled={busy}>
              {t("voidBill")}
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}
