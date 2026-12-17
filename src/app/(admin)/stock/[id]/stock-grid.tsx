"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { Swatch } from "@/components/shoe-art";
import { ErrorAlert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { SelectField, TextField } from "@/components/ui/field";
import { formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import { CHOOSE_STATUS, type PAIR_STATUSES } from "@/modules/inventory/racks";
import { changeStock, moveColour, type StockChange } from "@/modules/inventory/stock.actions";
import type { ErrorKey, Result } from "@/modules/system/result";

type Status = (typeof PAIR_STATUSES)[number];
type Place = { locationId: string; rack: string; status: Status; pairs: number };
type Cell = { variantId: string; sizeId: string; size: string; level: number; places: Place[]; cost?: string };
export type GridColour = { id: string; name: string; hex: string; cells: Cell[] };
type Rack = { id: string; code: string };
type Props = { colours: GridColour[]; sizes: { id: string; label: string }[]; racks: Rack[]; warns: boolean; canStatus: boolean };

const forSale = (p: Place) => p.status === "available" || p.status === "display";
const add = (places: Place[]) => places.reduce((sum, p) => sum + p.pairs, 0);

export function StockGrid({ colours, sizes, racks, warns, canStatus }: Props) {
  const t = useTranslations("stock");
  const locale = useLocale();
  const n = (value: number) => formatNumber(value, locale);
  const [picked, setPicked] = useState<{ colour: GridColour; cell: Cell } | null>(null);
  const [moving, setMoving] = useState<GridColour | null>(null);
  return (
    <>
      <div className="overflow-x-auto pb-1">
        <table className="border-separate border-spacing-1.5 tabular-nums">
          <thead>
            <tr>
              <td />
              {sizes.map((s) => (
                <th key={s.id} scope="col" className="text-xl font-bold">
                  {s.label}
                </th>
              ))}
              <th scope="col" className="pl-3 font-medium text-muted">
                {t("total")}
              </th>
              <td />
            </tr>
          </thead>
          <tbody>
            {colours.map((c) => (
              <tr key={c.id}>
                <th scope="row" className="pr-3 text-left font-semibold whitespace-nowrap">
                  <span className="flex items-center gap-2.5">
                    <Swatch hex={c.hex} />
                    {c.name}
                  </span>
                </th>
                {sizes.map((s) => {
                  const cell = c.cells.find((x) => x.sizeId === s.id);
                  if (!cell) return <td key={s.id} />;
                  const sellable = add(cell.places.filter(forSale));
                  const away = add(cell.places) - sellable;
                  const low = warns && sellable <= cell.level;
                  const where = [...new Set(cell.places.filter(forSale).map((p) => p.rack))];
                  return (
                    <td key={s.id} className="align-top">
                      <button
                        type="button"
                        aria-label={t("cell", { colour: c.name, size: s.label, pairs: sellable })}
                        onClick={() => setPicked({ colour: c, cell })}
                        className={cn(
                          "flex h-full min-h-18 w-21 flex-col items-center justify-center rounded-box border px-1 py-1.5 leading-tight transition-colors hover:bg-surface-2",
                          sellable <= 0 ? "border-dashed border-danger" : low ? "border-warning" : "border-input",
                        )}
                      >
                        <strong className={cn("text-2xl", sellable <= 0 ? "text-danger" : low && "text-warning")}>{n(sellable)}</strong>
                        {low && <span className={cn("text-[13px]", sellable <= 0 ? "text-danger" : "text-warning")}>{t(sellable > 0 ? "lowMark" : "outMark")}</span>}
                        {where.slice(0, 2).map((rack) => (
                          <span key={rack} className="max-w-full truncate text-[13px] text-muted">
                            {rack}
                          </span>
                        ))}
                        {away > 0 && <span className="text-[13px] text-warning">{`+${n(away)}`}</span>}
                      </button>
                    </td>
                  );
                })}
                <td className="pl-3 text-center text-xl font-bold">{n(add(c.cells.flatMap((x) => x.places)))}</td>
                <td className="pl-3">
                  <Button className="whitespace-nowrap" disabled={racks.length < 2} aria-label={t("moveColourTitle", { colour: c.name })} onClick={() => setMoving(c)}>
                    {t("moveColour")}
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {picked && (
        <PairDialog
          title={`${picked.colour.name} ${picked.cell.size}`}
          cell={picked.cell}
          racks={racks}
          canStatus={canStatus}
          onClose={() => setPicked(null)}
        />
      )}
      {moving && <MoveDialog colour={moving} racks={racks} onClose={() => setMoving(null)} />}
    </>
  );
}

function useSave(onDone: () => void) {
  const [error, setError] = useState<ErrorKey | null>(null);
  const [fields, setFields] = useState<Record<string, ErrorKey>>({});
  const [busy, start] = useTransition();
  return {
    error,
    fields,
    busy,
    save(work: () => Promise<Result>) {
      setError(null);
      setFields({});
      start(async () => {
        try {
          const result = await work();
          if (result.ok) onDone();
          else {
            setError(result.error);
            setFields(result.fields ?? {});
          }
        } catch {
          setError("network");
        }
      });
    },
  };
}

function MoveDialog({ colour, racks, onClose }: { colour: GridColour; racks: Rack[]; onClose: () => void }) {
  const t = useTranslations("stock");
  const tf = useTranslations("form");
  const { error, fields, busy, save } = useSave(onClose);
  return (
    <Dialog open onClose={onClose} title={t("moveColourTitle", { colour: colour.name })}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          const to = String(new FormData(e.currentTarget).get("to") ?? "");
          save(() => moveColour(colour.id, to));
        }}
      >
        <p>{t("moveColourBody")}</p>
        <RackSelect racks={racks} error={fields.toLocationId} />
        <ErrorAlert error={error} />
        <div className="flex justify-end gap-2.5">
          <Button onClick={onClose}>{tf("cancel")}</Button>
          <Button type="submit" variant="accent" disabled={busy}>
            {t("move")}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function RackSelect({ racks, error }: { racks: Rack[]; error?: ErrorKey }) {
  const t = useTranslations("stock");
  return (
    <SelectField label={t("rackTo")} name="to" defaultValue="" error={error}>
      <option value="" disabled>
        {t("chooseRack")}
      </option>
      {racks.map((r) => (
        <option key={r.id} value={r.id}>
          {r.code}
        </option>
      ))}
    </SelectField>
  );
}

const WHAT = ["rack", "status", "count"] as const;
const WHAT_TEXT = { rack: "doRack", status: "doStatus", count: "doCount" } as const;

function PairDialog({ title, cell, racks, canStatus, onClose }: { title: string; cell: Cell; racks: Rack[]; canStatus: boolean; onClose: () => void }) {
  const t = useTranslations("stock");
  const ts = useTranslations("pairStatus");
  const tf = useTranslations("form");
  const locale = useLocale();
  const n = (value: number) => formatNumber(value, locale);
  const { error, fields, busy, save } = useSave(onClose);
  // Without pairs there is still one place to correct: the default rack.
  const places: Place[] = cell.places.length ? cell.places : [{ locationId: racks[0].id, rack: racks[0].code, status: "available", pairs: 0 }];
  const choices = WHAT.filter((w) => (w === "status" ? canStatus : true) && (w === "count" || cell.places.length > 0));
  const [what, setWhat] = useState<(typeof WHAT)[number]>(choices[0]);
  const [index, setIndex] = useState(0);
  const place = places[index];

  function submit(form: FormData) {
    const text = (name: string) => String(form.get(name) ?? "");
    const common = { variantId: cell.variantId, locationId: place.locationId, status: place.status, pairs: text("pairs"), note: text("note") };
    const change: StockChange =
      what === "rack"
        ? { what, ...common, toLocationId: text("to") }
        : what === "status"
          ? { what, ...common, toStatus: text("toStatus") as (typeof CHOOSE_STATUS)[number] }
          : { what, ...common, was: place.pairs };
    save(() => changeStock(change));
  }

  return (
    <Dialog open onClose={onClose} title={title}>
      <div className="flex flex-col gap-4">
        <div>
          <p className="font-semibold">{t("where")}</p>
          {cell.places.length ? (
            <ul>
              {cell.places.map((p) => (
                <li key={`${p.locationId}${p.status}`} className="flex justify-between gap-4 border-b border-line py-1.5 last:border-b-0">
                  <span>
                    {p.rack} <span className={p.status === "available" ? "text-muted" : "text-warning"}>{ts(p.status)}</span>
                  </span>
                  <strong className="tabular-nums">{n(p.pairs)}</strong>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted">{t("none")}</p>
          )}
          <p className="mt-1 text-sm text-muted">
            <span className="block">{t("warnAt", { pairs: n(cell.level) })}</span>
            {cell.cost && <span className="block">{t("cost", { cost: cell.cost })}</span>}
          </p>
        </div>
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            submit(new FormData(e.currentTarget));
          }}
        >
          <fieldset>
            <legend className="mb-1.5 font-semibold">{t("do")}</legend>
            <div className="flex flex-wrap gap-2">
              {choices.map((w) => (
                <label
                  key={w}
                  className={cn(
                    "inline-flex min-h-11 items-center rounded-control border px-3 font-medium has-focus-visible:outline-3 has-focus-visible:outline-info",
                    w === what ? "border-primary bg-surface-2 ring-1 ring-primary" : "border-input hover:bg-surface-2",
                  )}
                >
                  <input type="radio" name="what" checked={w === what} onChange={() => setWhat(w)} className="sr-only" />
                  {t(WHAT_TEXT[w])}
                </label>
              ))}
            </div>
          </fieldset>
          {places.length > 1 && (
            <SelectField label={t("which")} value={index} onChange={(e) => setIndex(Number(e.target.value))}>
              {places.map((p, i) => (
                <option key={i} value={i}>
                  {t("place", { rack: p.rack, status: ts(p.status), pairs: n(p.pairs) })}
                </option>
              ))}
            </SelectField>
          )}
          {what === "rack" && <RackSelect racks={racks.filter((r) => r.id !== place.locationId)} error={fields.toLocationId} />}
          {what === "status" && (
            <SelectField key={place.status} label={t("statusTo")} name="toStatus" error={fields.toStatus}>
              {CHOOSE_STATUS.filter((s) => s !== place.status).map((s) => (
                <option key={s} value={s}>
                  {ts(s)}
                </option>
              ))}
            </SelectField>
          )}
          <TextField
            // The usual answer is filled in: all pairs for a move, one pair for a damaged box.
            key={`${what}${index}`}
            label={t(what === "count" ? "counted" : "howMany")}
            name="pairs"
            inputMode="numeric"
            defaultValue={what === "status" ? "1" : String(place.pairs)}
            error={fields.pairs}
            autoComplete="off"
            className="text-lg font-semibold tabular-nums"
          />
          <TextField label={t(what === "rack" ? "noteOptional" : "reason")} name="note" error={fields.note} autoComplete="off" required={what !== "rack"} />
          <ErrorAlert error={error} />
          <div className="flex justify-end gap-2.5">
            <Button onClick={onClose}>{tf("cancel")}</Button>
            <Button type="submit" variant="accent" disabled={busy || place.status === "reserved"}>
              {tf("save")}
            </Button>
          </div>
        </form>
      </div>
    </Dialog>
  );
}
