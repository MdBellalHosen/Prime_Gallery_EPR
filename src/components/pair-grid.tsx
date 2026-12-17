"use client";

import { useLocale } from "next-intl";
import type { ReactNode } from "react";
import { Swatch } from "@/components/shoe-art";
import { formatNumber } from "@/lib/format";
import { parsePairs } from "@/lib/money";
import { cn } from "@/lib/utils";

export const box = (colourId: string, sizeId: string) => `${colourId}|${sizeId}`;

type Props = {
  title: string;
  totalLabel: string;
  colours: { id: string; name: string; hex: string }[];
  sizes: { id: string; label: string }[];
  /** What is in each box, by `colourId|sizeId`. */
  valueOf: (key: string) => string;
  onChange: (key: string, text: string) => void;
  labelOf: (colour: string, size: string) => string;
  /** Small text under a box. */
  noteOf?: (key: string) => ReactNode;
  /** Without a box, for a size that is not part of this. */
  hasBox?: (key: string) => boolean;
  changed?: (key: string) => boolean;
  tooMany?: (key: string) => boolean;
  disabled?: boolean;
};

/** Colour × size boxes for pairs. Used for stock, purchases, deliveries and returns. */
export function PairGrid(p: Props) {
  const locale = useLocale();
  const n = (value: number) => formatNumber(value, locale);
  const pairs = (key: string) => (p.hasBox?.(key) === false ? 0 : parsePairs(p.valueOf(key)));
  return (
    <div className="overflow-x-auto pb-1">
      <table className="border-separate border-spacing-0 tabular-nums">
        <caption className="sr-only">{p.title}</caption>
        <thead>
          <tr>
            <th scope="col" className="pr-4 text-left font-medium text-muted">
              {p.title}
            </th>
            {p.sizes.map((s) => (
              <th key={s.id} scope="col" className="px-1 pb-1.5 text-xl font-bold">
                {s.label}
              </th>
            ))}
            <th scope="col" className="pl-4 text-right font-medium text-muted">
              {p.totalLabel}
            </th>
          </tr>
        </thead>
        <tbody>
          {p.colours.map((c) => (
            <tr key={c.id} className="align-top">
              <th scope="row" className="py-1 pr-4 text-left font-semibold whitespace-nowrap">
                <span className="flex min-h-12 items-center gap-2.5">
                  <Swatch hex={c.hex} />
                  {c.name}
                </span>
              </th>
              {p.sizes.map((s) => {
                const key = box(c.id, s.id);
                if (p.hasBox?.(key) === false) return <td key={s.id} />;
                const wrong = pairs(key) === null || p.tooMany?.(key);
                return (
                  <td key={s.id} className="px-1 py-1 text-center">
                    <input
                      inputMode="numeric"
                      aria-label={p.labelOf(c.name, s.label)}
                      aria-invalid={wrong || undefined}
                      value={p.valueOf(key)}
                      placeholder={n(0)}
                      disabled={p.disabled}
                      onFocus={(e) => e.target.select()}
                      onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
                      onChange={(e) => p.onChange(key, e.target.value)}
                      className={cn(
                        "h-12 w-15 rounded-box border bg-surface text-center text-lg font-semibold placeholder:font-normal placeholder:text-muted aria-invalid:border-danger aria-invalid:text-danger disabled:opacity-70",
                        p.changed?.(key) ? "border-primary bg-surface-2" : "border-input",
                      )}
                    />
                    {p.noteOf && <span className="block min-h-4.5 text-[13px] leading-tight text-muted">{p.noteOf(key)}</span>}
                  </td>
                );
              })}
              <td className="py-1 pl-4 text-right text-lg leading-12 font-bold">
                {n(p.sizes.reduce((sum, s) => sum + (pairs(box(c.id, s.id)) ?? 0), 0))}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
