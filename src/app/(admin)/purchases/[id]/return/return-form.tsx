"use client";

import { useLocale, useTranslations } from "next-intl";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { MoneyField } from "@/components/money-field";
import { PairGrid } from "@/components/pair-grid";
import type { ShoeShape } from "@/components/shoe-art";
import { ErrorAlert } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { SelectField, TextField } from "@/components/ui/field";
import { formatNumber } from "@/lib/format";
import { formatMoney, parseMoney, parsePairs } from "@/lib/money";
import { fromPoisha, toPoisha } from "@/modules/purchasing/math";
import { sendBack, type ReturnInput } from "@/modules/purchasing/purchase.actions";
import type { ErrorKey } from "@/modules/system/result";
import { ShoeHeading } from "../shoe-heading";

export type ReturnShoe = {
  key: string;
  name: string;
  number: string;
  photo: string | null;
  shape: ShoeShape;
  colours: { id: string; name: string; hex: string }[];
  sizes: { id: string; label: string }[];
  credit: string;
  left: Record<string, { lineId: string; pairs: number }>;
};
const FROM = ["available", "damaged", "mismatched", "claim"] as const;

export function ReturnForm({ purchaseId, shoes, today }: { purchaseId: string; shoes: ReturnShoe[]; today: string }) {
  const t = useTranslations("purchase");
  const ts = useTranslations("shoe");
  const tp = useTranslations("pairStatus");
  const tf = useTranslations("form");
  const locale = useLocale();
  const router = useRouter();
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [credit, setCredit] = useState<Record<string, string>>(() => Object.fromEntries(shoes.map((s) => [s.key, s.credit])));
  const [error, setError] = useState<ErrorKey | null>(null);
  const [fields, setFields] = useState<Record<string, ErrorKey>>({});
  const [busy, start] = useTransition();
  const lines = shoes.flatMap((s) =>
    Object.values(s.left).map((l) => ({ lineId: l.lineId, pairs: parsePairs(typed[l.lineId] ?? ""), credit: credit[s.key] })),
  );
  const total = lines.reduce((sum, l) => sum + (l.pairs ?? 0), 0);
  const amount = lines.reduce((sum, l) => sum + (l.pairs ?? 0) * toPoisha(parseMoney(l.credit) ?? "0"), 0);

  function submit(form: FormData) {
    const text = (name: string) => String(form.get(name) ?? "");
    setError(null);
    setFields({});
    if (lines.some((l) => l.pairs === null)) return setError("pairsInvalid");
    start(async () => {
      try {
        const result = await sendBack(purchaseId, {
          date: text("date"),
          reason: text("reason"),
          fromStatus: text("fromStatus") as ReturnInput["fromStatus"],
          lines: lines.flatMap((l) => (l.pairs ? [{ ...l, pairs: l.pairs }] : [])),
        });
        if (result.ok) router.push(`/purchases/${purchaseId}`);
        else {
          setError(result.error);
          setFields(result.fields ?? {});
        }
      } catch {
        setError("network");
      }
    });
  }

  if (!shoes.length)
    return (
      <Card>
        <p>{t("nothingReturn")}</p>
        <Link href={`/purchases/${purchaseId}`} className={buttonVariants({ className: "self-start" })}>
          {t("back")}
        </Link>
      </Card>
    );
  return (
    <form
      noValidate
      className="flex flex-col gap-4.5"
      // The bar at the bottom shows the total again as soon as something is corrected.
      onChange={() => setError(null)}
      onSubmit={(e) => {
        e.preventDefault();
        submit(new FormData(e.currentTarget));
      }}
    >
      <Card>
        <div className="grid gap-4 sm:grid-cols-3">
          <TextField label={t("reason")} name="reason" error={fields.reason} autoComplete="off" required />
          <SelectField label={t("from")} name="fromStatus" defaultValue="available">
            {FROM.map((s) => (
              <option key={s} value={s}>
                {tp(s)}
              </option>
            ))}
          </SelectField>
          <TextField label={t("date")} name="date" type="date" max={today} defaultValue={today} error={fields.date} />
        </div>
      </Card>
      {shoes.map((s) => (
        <Card key={s.key}>
          <div className="flex flex-wrap items-end justify-between gap-4">
            <ShoeHeading shoe={s} />
            <div className="w-52">
              <MoneyField
                label={t("credit")}
                value={credit[s.key]}
                onChange={(e) => setCredit({ ...credit, [s.key]: e.target.value })}
                error={Object.values(s.left).map((l) => fields[`credit.${l.lineId}`]).find(Boolean)}
              />
            </div>
          </div>
          <PairGrid
            title={t("returned")}
            totalLabel={ts("rowTotal")}
            colours={s.colours}
            sizes={s.sizes}
            hasBox={(key) => key in s.left}
            valueOf={(key) => typed[s.left[key].lineId] ?? ""}
            onChange={(key, text) => setTyped({ ...typed, [s.left[key].lineId]: text })}
            labelOf={(colour, size) => `${s.name}, ${ts("cell", { colour, size })}`}
            tooMany={(key) => (parsePairs(typed[s.left[key].lineId] ?? "") ?? 0) > s.left[key].pairs}
            noteOf={(key) => formatNumber(s.left[key].pairs, locale)}
          />
          <p className="-mt-2 text-sm text-muted">{t("smallReturn")}</p>
        </Card>
      ))}
      <div className="sticky bottom-0 z-10 -mx-4 -mb-4 flex flex-wrap items-center justify-end gap-3 border-t border-line bg-bg px-4 py-3 md:-mx-6 md:-mb-5 md:px-6">
        <div className="mr-auto">
          <ErrorAlert error={error} />
          {!error && (
            <p role="status" className="text-lg font-bold tabular-nums">
              {t("returnTotal", { amount: formatMoney(fromPoisha(amount), locale) })}
            </p>
          )}
        </div>
        <Link href={`/purchases/${purchaseId}`} className={buttonVariants()}>
          {tf("cancel")}
        </Link>
        <Button type="submit" variant="accent" disabled={busy || !total}>
          {t("returnButton", { pairs: total })}
        </Button>
      </div>
    </form>
  );
}
