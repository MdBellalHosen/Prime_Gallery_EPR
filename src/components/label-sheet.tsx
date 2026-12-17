"use client";

import { Printer } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { createPortal } from "react-dom";
import { Barcode } from "@/components/barcode";
import { Swatch } from "@/components/shoe-art";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { parsePairs } from "@/lib/money";

export type LabelItem = {
  id: string;
  /** In English, like everything on the label, so every cashier, customer and scanner reads the same thing. */
  shoeName: string;
  number: string;
  colour: string;
  labelColour: string;
  hex: string;
  size: string;
  barcode: string;
  price: string;
  pairs: number;
};
type Shared = { width: number; height: number; shopName: string };

const MAX = 2000;

export function LabelSheet({ items, ...shared }: Shared & { items: LabelItem[] }) {
  const t = useTranslations("labels");
  const ts = useTranslations("shoe");
  const several = new Set(items.map((i) => i.number)).size > 1;
  const [counts, setCounts] = useState(() => Object.fromEntries(items.map((i) => [i.id, String(i.pairs)])));
  const [perPair, setPerPair] = useState(1);
  const [printing, setPrinting] = useState(false);

  const count = (item: LabelItem) => (parsePairs(counts[item.id]) ?? 0) * perPair;
  const total = items.reduce((sum, item) => sum + count(item), 0);
  const sample = items.find((i) => count(i)) ?? items[0];

  function print() {
    // The labels are put on the page only for printing. A thousand of them would slow down typing.
    setPrinting(true);
    addEventListener("afterprint", () => setPrinting(false), { once: true });
    requestAnimationFrame(() => setTimeout(() => window.print(), 50));
  }

  return (
    <div className="grid items-start gap-4.5 lg:grid-cols-[1.3fr_1fr]">
      <Card>
        <label className="flex flex-wrap items-center justify-between gap-3 font-semibold">
          {t("perPair")}
          <select
            value={perPair}
            onChange={(e) => setPerPair(Number(e.target.value))}
            className="min-h-11 rounded-control border border-input bg-surface px-3 font-normal"
          >
            <option value={1}>{t("boxOnly")}</option>
            <option value={2}>{t("boxShoe")}</option>
          </select>
        </label>
        <ul className="gap-x-6 sm:columns-2">
          {items.map((item) => (
            <li key={item.id} className="flex break-inside-avoid items-center gap-2.5 border-t border-line py-1.5">
              <Swatch hex={item.hex} />
              <span className="mr-auto">
                {several && <span className="block text-sm leading-tight text-muted">{item.shoeName}</span>}
                {item.colour} <strong className="text-lg tabular-nums">{item.size}</strong>
              </span>
              <input
                inputMode="numeric"
                aria-label={ts("fieldOf", { field: t("count"), colour: item.colour, size: item.size })}
                aria-invalid={parsePairs(counts[item.id]) === null || undefined}
                value={counts[item.id]}
                onFocus={(e) => e.target.select()}
                onChange={(e) => setCounts({ ...counts, [item.id]: e.target.value })}
                className="h-11 w-16 rounded-box border border-input bg-surface text-center text-lg font-semibold tabular-nums aria-invalid:border-danger"
              />
            </li>
          ))}
        </ul>
      </Card>
      <Card title={t("preview")}>
        <div className="grid place-items-center rounded-control bg-stage p-6">
          {sample && (
            <div className="shadow-md">
              <Label item={sample} {...shared} zoom={Math.min(1.6, 80 / shared.width)} />
            </div>
          )}
        </div>
        <p className="text-muted">{t(total ? "printHint" : "none")}</p>
        <Button variant="accent" size="large" disabled={!total || total > MAX || printing} onClick={print}>
          <Printer size={22} aria-hidden />
          {t("print", { count: total })}
        </Button>
      </Card>

      {printing &&
        createPortal(
          <div id="print-labels">
            {/* The paper is exactly one label, so the printer stops at every sticker. */}
            <style>{`@page{size:${shared.width}mm ${shared.height}mm;margin:0}`}</style>
            {items.flatMap((item) => Array.from({ length: count(item) }, (_, i) => <Label key={`${item.id}-${i}`} item={item} {...shared} zoom={1} />))}
          </div>,
          document.body,
        )}
    </div>
  );
}

/** Drawn in millimetres. Always black on white (PRD UI-11). */
function Label({ item, width, height, shopName, zoom }: Shared & { item: LabelItem; zoom: number }) {
  const t = useTranslations("labels");
  const mm = (value: number) => `${value * zoom}mm`;
  // Text grows with the paper. 25 mm is the normal height.
  const text = (value: number) => mm(value * Math.min(height / 25, width / 50));
  return (
    <div
      className="label flex flex-col overflow-hidden bg-white leading-[1.15] text-black"
      style={{ width: mm(width), height: mm(height), padding: `${mm(1.3)} ${mm(2.5)}`, fontSize: text(2.5) }}
    >
      <div className="flex items-start justify-between" style={{ gap: mm(1.5) }}>
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{shopName}</p>
          <p className="truncate font-bold" style={{ fontSize: text(3) }}>
            {item.shoeName}
          </p>
          <p className="truncate">
            {item.number} {item.labelColour}
          </p>
          <p className="font-bold" style={{ fontSize: text(3.4) }}>
            {item.price}
          </p>
        </div>
        <p aria-label={`${t("sizeWord")} ${item.size}`} className="font-bold" style={{ fontSize: text(item.size.length > 3 ? 6 : 10), lineHeight: 0.95 }}>
          {item.size}
        </p>
      </div>
      <div className="min-h-0 flex-1" style={{ paddingTop: mm(0.8) }}>
        <Barcode text={item.barcode} className="size-full" />
      </div>
      <p className="text-center tabular-nums" style={{ fontSize: text(2.3), letterSpacing: "0.08em" }}>
        {item.barcode}
      </p>
    </div>
  );
}
