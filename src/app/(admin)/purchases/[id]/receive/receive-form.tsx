"use client";

import { useLocale, useTranslations } from "next-intl";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { PairGrid } from "@/components/pair-grid";
import type { ShoeShape } from "@/components/shoe-art";
import { ErrorAlert } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { SelectField } from "@/components/ui/field";
import { formatNumber } from "@/lib/format";
import { parsePairs } from "@/lib/money";
import { receive } from "@/modules/purchasing/purchase.actions";
import type { ErrorKey } from "@/modules/system/result";
import { ShoeHeading } from "../shoe-heading";

export type ArrivingShoe = {
  key: string;
  name: string;
  nameEn: string;
  number: string;
  photo: string | null;
  shape: ShoeShape;
  colours: { id: string; name: string; hex: string }[];
  sizes: { id: string; label: string }[];
  rackId: string;
  /** Pairs still to come, by `colourId|sizeId`. */
  left: Record<string, { lineId: string; pairs: number }>;
};

export function ReceiveForm({ purchaseId, shoes, racks }: { purchaseId: string; shoes: ArrivingShoe[]; racks: { id: string; code: string }[] }) {
  const t = useTranslations("purchase");
  const ts = useTranslations("shoe");
  const tf = useTranslations("form");
  const locale = useLocale();
  const router = useRouter();
  const [typed, setTyped] = useState<Record<string, string>>(() =>
    Object.fromEntries(shoes.flatMap((s) => Object.values(s.left).map((l) => [l.lineId, String(l.pairs)]))),
  );
  const [rack, setRack] = useState<Record<string, string>>(() => Object.fromEntries(shoes.map((s) => [s.key, s.rackId])));
  const [error, setError] = useState<ErrorKey | null>(null);
  const [busy, start] = useTransition();
  const all = shoes.flatMap((s) => Object.values(s.left).map((l) => ({ ...l, rackId: rack[s.key] })));
  const total = all.reduce((sum, l) => sum + (parsePairs(typed[l.lineId]) ?? 0), 0);

  function submit() {
    setError(null);
    if (all.some((l) => parsePairs(typed[l.lineId]) === null)) return setError("pairsInvalid");
    start(async () => {
      try {
        const result = await receive(
          purchaseId,
          all.flatMap((l) => {
            const pairs = parsePairs(typed[l.lineId])!;
            return pairs ? [{ lineId: l.lineId, pairs, locationId: l.rackId }] : [];
          }),
        );
        if (result.ok) router.push(`/purchases/${purchaseId}`);
        else setError(result.error);
      } catch {
        setError("network");
      }
    });
  }

  if (!shoes.length)
    return (
      <Card>
        <p>{t("nothingLeft")}</p>
        <Link href={`/purchases/${purchaseId}`} className={buttonVariants({ className: "self-start" })}>
          {t("back")}
        </Link>
      </Card>
    );
  return (
    <form
      className="flex flex-col gap-4.5"
      // The bar at the bottom shows the total again as soon as something is corrected.
      onChange={() => setError(null)}
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      {shoes.map((s) => (
        <Card key={s.key}>
          <div className="flex flex-wrap items-end justify-between gap-4">
            <ShoeHeading shoe={s} />
            <div className="w-56">
              <SelectField label={t("rack")} value={rack[s.key]} onChange={(e) => setRack({ ...rack, [s.key]: e.target.value })}>
                {racks.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.code}
                  </option>
                ))}
              </SelectField>
            </div>
          </div>
          <PairGrid
            title={t("arrived")}
            totalLabel={ts("rowTotal")}
            colours={s.colours}
            sizes={s.sizes}
            hasBox={(key) => key in s.left}
            valueOf={(key) => typed[s.left[key].lineId]}
            onChange={(key, text) => setTyped({ ...typed, [s.left[key].lineId]: text })}
            labelOf={(colour, size) => `${s.name}, ${ts("cell", { colour, size })}`}
            tooMany={(key) => (parsePairs(typed[s.left[key].lineId]) ?? 0) > s.left[key].pairs}
            changed={(key) => parsePairs(typed[s.left[key].lineId]) !== s.left[key].pairs}
            noteOf={(key) => t("expected", { pairs: formatNumber(s.left[key].pairs, locale) })}
          />
        </Card>
      ))}
      <div className="sticky bottom-0 z-10 -mx-4 -mb-4 flex flex-wrap items-center justify-end gap-3 border-t border-line bg-bg px-4 py-3 md:-mx-6 md:-mb-5 md:px-6">
        <div className="mr-auto">
          <ErrorAlert error={error} />
        </div>
        <Link href={`/purchases/${purchaseId}`} className={buttonVariants()}>
          {tf("cancel")}
        </Link>
        <Button type="submit" variant="accent" size="large" disabled={busy || !total}>
          {t("receiveButton", { pairs: total })}
        </Button>
      </div>
    </form>
  );
}
