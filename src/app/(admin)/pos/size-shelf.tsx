"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { ShoeArt, Swatch } from "@/components/shoe-art";
import { Button } from "@/components/ui/button";
import { formatNumber } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { nameOf } from "@/lib/names";
import { fromPoisha } from "@/lib/poisha";
import { cn } from "@/lib/utils";
import type { PosCell, PosShoe } from "@/modules/selling/find";
import { moreInSize } from "@/modules/selling/pos.actions";

type Props = {
  shoe: PosShoe;
  colourId: string;
  size: string | null;
  onColour: (colourId: string) => void;
  onSize: (size: string) => void;
  onAdd: (variantId: string, belowZero?: boolean) => void;
  onShoe: (shoe: PosShoe, size: string) => void;
  belowZero: boolean;
};

/** The sizes of a shoe as boxes on a shelf (PRD 9.4). A full stack is plenty, one box is the last pair, a dashed slot is sold out. */
export function SizeShelf({ shoe, colourId, size, onColour, onSize, onAdd, onShoe, belowZero }: Props) {
  const t = useTranslations("pos");
  const locale = useLocale();
  const n = (value: number) => formatNumber(value, locale);
  const shelf = useRef<HTMLDivElement>(null);
  const colour = shoe.colours.find((c) => c.id === colourId) ?? shoe.colours[0];
  const cells = colour?.cells ?? [];
  const cell = cells.find((c) => c.size === size) ?? null;
  const name = nameOf(shoe, locale);

  function walk(step: number) {
    const at = cells.findIndex((c) => c.size === size);
    const next = cells[Math.max(0, Math.min(cells.length - 1, at < 0 ? 0 : at + step))];
    if (!next) return;
    onSize(next.size);
    shelf.current?.querySelector<HTMLButtonElement>(`[data-size="${CSS.escape(next.size)}"]`)?.focus();
  }

  // A size that was scanned or searched for can be outside a long shelf.
  useEffect(() => {
    if (size) shelf.current?.querySelector(`[data-size="${CSS.escape(size)}"]`)?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [size, colourId]);

  if (!colour) return null;
  return (
    <section aria-label={t("shelf")} className="flex flex-wrap overflow-hidden rounded-card bg-surface">
      <div className="flex min-w-0 flex-[1_1_230px] flex-col justify-between gap-3 bg-stage p-5 max-sm:flex-row max-sm:items-center max-sm:p-4">
        <div className="max-sm:flex-1">
          <h2 className="text-2xl leading-tight font-bold">{name}</h2>
          <p className="tabular-nums">{shoe.number}</p>
        </div>
        <div key={colour.id} className="animate-page max-sm:w-28">
          {colour.photo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={`/photos/${colour.photo}.webp`} alt={`${name}, ${nameOf(colour, locale)}`} className="mx-auto max-h-44 object-contain" />
          ) : (
            <ShoeArt shape={shoe.shape} hex={colour.hex} />
          )}
        </div>
        <p className="text-3xl leading-none font-bold tabular-nums max-sm:hidden">{formatMoney(fromPoisha(cell?.price ?? shoe.price), locale)}</p>
      </div>
      <div className="flex min-w-0 flex-[3_1_430px] flex-col gap-4 p-5 max-sm:p-4">
        <div role="group" aria-label={t("colour")} className="flex flex-wrap gap-2">
          {shoe.colours.map((c) => (
            <button
              key={c.id}
              type="button"
              aria-pressed={c.id === colour.id}
              onClick={() => onColour(c.id)}
              className={cn(
                "inline-flex min-h-11 items-center gap-2 rounded-control border px-3 font-medium transition-colors",
                c.id === colour.id ? "border-primary bg-surface-2 ring-1 ring-primary" : "border-input hover:bg-surface-2",
              )}
            >
              <Swatch hex={c.hex} />
              {nameOf(c, locale)}
            </button>
          ))}
        </div>

        <div className="mt-auto">
          <div
            ref={shelf}
            key={`${shoe.id}${colour.id}`}
            role="group"
            aria-label={t("shelf")}
            className="flex items-end gap-2 overflow-x-auto px-1 pt-2 2xl:gap-3"
            onKeyDown={(e) => {
              if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
                e.preventDefault();
                walk(e.key === "ArrowRight" ? 1 : -1);
              }
            }}
          >
            {cells.map((c, i) => (
              <SizeBox
                key={c.variantId}
                cell={c}
                delay={i * 20}
                picked={c.size === size}
                label={t("sizeLabel", { size: c.size, pairs: Math.max(0, c.pairs) })}
                count={n(Math.max(0, c.pairs))}
                // The first press picks the size, the second one sells it. Enter does the same.
                onPress={() => (c.size === size && c.pairs > 0 ? onAdd(c.variantId) : onSize(c.size))}
              />
            ))}
          </div>
          <div className="h-2.5 rounded-b-box bg-shelf" />
        </div>

        <div className="flex min-h-14 flex-wrap items-center gap-x-4 gap-y-2" aria-live="polite">
          {!cell && <p className="text-muted">{t("pickSize")}</p>}
          {cell && cell.pairs > 0 && (
            <>
              <p className="mr-auto">
                <strong className="text-2xl tabular-nums">{cell.size}</strong>{" "}
                <span className={cell.pairs === 1 ? "font-semibold text-warning" : ""}>{t("left", { pairs: cell.pairs })}</span>
                {cell.rack && <span className="text-muted"> {t("rack", { rack: cell.rack })}</span>}
                {cell.displayOnly && <span className="block font-semibold text-warning">{t("onDisplay")}</span>}
              </p>
              <Button variant="accent" size="large" onClick={() => onAdd(cell.variantId)}>
                {t("add")}
              </Button>
            </>
          )}
          {cell && cell.pairs <= 0 && (
            <SoldOut key={cell.variantId} shoe={shoe} cell={cell} onColour={onColour} onShoe={onShoe}>
              {belowZero && (
                <Button onClick={() => onAdd(cell.variantId, true)} className="border-warning text-warning">
                  {t("sellAnyway")}
                </Button>
              )}
            </SoldOut>
          )}
        </div>
      </div>
    </section>
  );
}

function SizeBox({ cell, picked, delay, label, count, onPress }: { cell: PosCell; picked: boolean; delay: number; label: string; count: string; onPress: () => void }) {
  const stack = Math.min(3, Math.max(0, cell.pairs));
  return (
    <button
      type="button"
      data-size={cell.size}
      aria-label={label}
      aria-pressed={picked}
      onClick={onPress}
      className={cn("min-w-13 flex-1 scroll-mx-2 animate-settle transition-transform duration-120 ease-box hover:-translate-y-1.5 sm:min-w-16", picked && "-translate-y-1.5")}
      style={{ animationDelay: `${delay}ms` }}
    >
      {stack === 0 ? (
        <span
          className={cn(
            "flex h-28 flex-col items-center justify-center rounded-t-box border-2 border-b-0 border-dashed leading-tight",
            picked ? "border-accent" : "border-input text-muted",
          )}
        >
          <span className="text-2xl font-bold tabular-nums sm:text-3xl">{cell.size}</span>
          <span className="text-sm">{count}</span>
        </span>
      ) : (
        Array.from({ length: stack }, (_, level) => {
          const front = level === stack - 1;
          return (
            <span key={level} className="block" style={{ marginInline: (stack - 1 - level) * 2 }}>
              <span className={cn("-mx-[3px] block h-2 rounded-t-[3px]", front && picked ? "bg-accent-lid" : "bg-box-lid")} />
              <span
                className={cn(
                  "grid place-content-center text-center leading-none",
                  front ? "h-24" : "h-5",
                  front && picked ? "bg-accent text-on-accent" : "bg-box",
                )}
              >
                {front && (
                  <>
                    <span className="text-2xl font-bold tabular-nums sm:text-3xl">{cell.size}</span>
                    <span className="mt-1.5 text-sm font-medium tabular-nums">{count}</span>
                  </>
                )}
              </span>
            </span>
          );
        })
      )}
    </button>
  );
}

/** The same size in another colour, then other shoes in this size (PRD POS-05). */
function SoldOut({ shoe, cell, onColour, onShoe, children }: { shoe: PosShoe; cell: PosCell; onColour: Props["onColour"]; onShoe: Props["onShoe"]; children: React.ReactNode }) {
  const t = useTranslations("pos");
  const locale = useLocale();
  const [similar, setSimilar] = useState<PosShoe[] | null>(null);
  const colours = shoe.colours.flatMap((c) => {
    const pairs = c.cells.find((x) => x.size === cell.size)?.pairs ?? 0;
    return pairs > 0 ? [{ colour: c, pairs }] : [];
  });
  useEffect(() => {
    let here = true;
    moreInSize(shoe.id, cell.size).then(
      (result) => here && setSimilar(result.ok ? result.shoes : []),
      () => here && setSimilar([]),
    );
    return () => {
      here = false;
    };
  }, [shoe.id, cell.size]);
  return (
    <div className="flex w-full flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <p className="mr-auto">
          <strong className="text-2xl tabular-nums">{cell.size}</strong> <span className="font-semibold text-danger">{t("left", { pairs: 0 })}</span>
        </p>
        {children}
      </div>
      {colours.length > 0 && (
        <div>
          <p className="mb-1.5 font-semibold">{t("otherColours", { size: cell.size })}</p>
          <div className="flex flex-wrap gap-2">
            {colours.map(({ colour, pairs }) => (
              <Button key={colour.id} onClick={() => onColour(colour.id)}>
                <Swatch hex={colour.hex} />
                {t("offer", { name: nameOf(colour, locale), size: cell.size, pairs })}
              </Button>
            ))}
          </div>
        </div>
      )}
      {similar && similar.length > 0 && (
        <div>
          <p className="mb-1.5 font-semibold">{t("similar", { size: cell.size })}</p>
          <div className="flex flex-wrap gap-2">
            {similar.map((s) => (
              <Button key={s.id} onClick={() => onShoe(s, cell.size)}>
                {nameOf(s, locale)}
              </Button>
            ))}
          </div>
        </div>
      )}
      {similar && !similar.length && !colours.length && <p className="text-muted">{t("noneElse", { size: cell.size })}</p>}
    </div>
  );
}
