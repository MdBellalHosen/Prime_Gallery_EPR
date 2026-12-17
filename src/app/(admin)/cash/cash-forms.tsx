"use client";

import { Printer } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { MoneyField } from "@/components/money-field";
import { ErrorAlert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { TextField } from "@/components/ui/field";
import { formatNumber } from "@/lib/format";
import { formatMoney, parsePairs } from "@/lib/money";
import { countDrawer, explainDifference, moveCash, openDrawer } from "@/modules/cash/cash.actions";
import { NOTES } from "@/modules/cash/notes";
import type { ErrorKey, Result } from "@/modules/system/result";

function useAction() {
  const [error, setError] = useState<ErrorKey | null>(null);
  const [fields, setFields] = useState<Record<string, ErrorKey>>({});
  const [busy, start] = useTransition();
  function run<T>(work: () => Promise<Result<T>>, done: (result: T) => void = () => {}) {
    setError(null);
    setFields({});
    start(async () => {
      try {
        const result = await work();
        if (result.ok) done(result);
        else {
          setError(result.error);
          setFields(result.fields ?? {});
        }
      } catch {
        setError("network");
      }
    });
  }
  return { error, fields, busy, run };
}
const read = (form: HTMLFormElement) => {
  const data = new FormData(form);
  return (name: string) => String(data.get(name) ?? "");
};

export function OpenDrawerForm() {
  const t = useTranslations("cash");
  const router = useRouter();
  const { error, fields, busy, run } = useAction();
  return (
    <form
      noValidate
      className="flex max-w-md flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        const text = read(e.currentTarget);
        run(() => openDrawer({ openingCash: text("openingCash"), note: text("note") }), () => router.push("/pos"));
      }}
    >
      <MoneyField autoFocus label={t("openingCash")} name="openingCash" error={fields.openingCash} />
      <TextField label={t("note")} name="note" autoComplete="off" />
      <ErrorAlert error={error} />
      <Button type="submit" variant="accent" size="large" disabled={busy} className="self-start">
        {t("open")}
      </Button>
    </form>
  );
}

export function MoveCash({ direction }: { direction: "in" | "out" }) {
  const t = useTranslations("cash");
  const tf = useTranslations("form");
  const [open, setOpen] = useState(false);
  const { error, fields, busy, run } = useAction();
  return (
    <>
      <Button onClick={() => setOpen(true)}>{t(direction)}</Button>
      <Dialog open={open} onClose={() => setOpen(false)} title={t(direction)}>
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            const text = read(e.currentTarget);
            run(() => moveCash(direction, { amount: text("amount"), reason: text("reason") }), () => setOpen(false));
          }}
        >
          <MoneyField autoFocus label={t("amount")} name="amount" error={fields.amount} />
          <TextField label={t("reason")} name="reason" error={fields.reason} autoComplete="off" />
          <ErrorAlert error={error} />
          <div className="flex justify-end gap-2.5">
            <Button onClick={() => setOpen(false)}>{tf("cancel")}</Button>
            <Button type="submit" variant="accent" disabled={busy}>
              {tf("save")}
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}

/** Counting does not show what should be there (PRD ACC-03). */
export function CountDrawer() {
  const t = useTranslations("cash");
  const tf = useTranslations("form");
  const te = useTranslations("errors");
  const locale = useLocale();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [counts, setCounts] = useState<Record<string, string>>({});
  const { error, busy, run } = useAction();
  const wrong = NOTES.some((note) => parsePairs(counts[note] ?? "") === null);
  const total = NOTES.reduce<number>((sum, note) => sum + note * (parsePairs(counts[note] ?? "") ?? 0), 0);
  return (
    <>
      <Button variant="primary" onClick={() => setOpen(true)}>
        {t("count")}
      </Button>
      <Dialog open={open} onClose={() => setOpen(false)} title={t("countTitle")}>
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (wrong) return;
            run(
              () => countDrawer(Object.fromEntries(NOTES.map((note) => [note, parsePairs(counts[note] ?? "") ?? 0]))),
              ({ shiftId }) => router.push(`/cash/${shiftId}`),
            );
          }}
        >
          <p className="text-muted">{t("countIntro")}</p>
          <div className="grid grid-cols-2 gap-x-6 gap-y-2 tabular-nums">
            {NOTES.map((note, i) => {
              const count = parsePairs(counts[note] ?? "");
              return (
                <label key={note} className="flex items-center gap-2">
                  <span className="w-15 text-right text-lg font-bold">{formatNumber(note, locale)}</span>
                  <span aria-hidden>{"×"}</span>
                  <input
                    autoFocus={i === 0}
                    inputMode="numeric"
                    autoComplete="off"
                    aria-label={t("noteOf", { note: formatNumber(note, locale) })}
                    aria-invalid={count === null || undefined}
                    value={counts[note] ?? ""}
                    onChange={(e) => setCounts({ ...counts, [note]: e.target.value })}
                    className="h-11 w-18 rounded-box border border-input bg-surface text-center text-lg font-semibold aria-invalid:border-danger"
                  />
                </label>
              );
            })}
          </div>
          <p role="status" className="flex items-baseline justify-between border-t border-line pt-3 font-bold tabular-nums">
            {t("counted")}
            <span className="text-3xl">{formatMoney(total, locale)}</span>
          </p>
          {wrong && <p className="font-medium text-danger">{te("pairsInvalid")}</p>}
          <p className="text-sm text-muted">{t("closeWarn")}</p>
          <ErrorAlert error={error} />
          <div className="flex justify-end gap-2.5">
            <Button onClick={() => setOpen(false)}>{tf("cancel")}</Button>
            <Button type="submit" variant="accent" disabled={busy || wrong}>
              {t("close")}
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}

export function DifferenceForm({ shiftId }: { shiftId: string }) {
  const t = useTranslations("cash");
  const { error, fields, busy, run } = useAction();
  return (
    <form
      noValidate
      className="flex flex-col gap-3 print:hidden"
      onSubmit={(e) => {
        e.preventDefault();
        const text = read(e.currentTarget);
        run(() => explainDifference(shiftId, text("note")));
      }}
    >
      <TextField label={t("whyTitle")} name="note" error={fields.note} autoComplete="off" />
      <ErrorAlert error={error} />
      <Button type="submit" variant="accent" disabled={busy} className="self-start">
        {t("saveReason")}
      </Button>
    </form>
  );
}

export function PrintPage() {
  const t = useTranslations("cash");
  return (
    <Button onClick={() => window.print()} className="print:hidden">
      <Printer size={19} aria-hidden />
      {t("print")}
    </Button>
  );
}
