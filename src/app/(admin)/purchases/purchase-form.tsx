"use client";

import { Plus, Search, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ListItemDialog, type ChartOption } from "@/components/list-item-dialog";
import { MoneyField } from "@/components/money-field";
import { box, PairGrid } from "@/components/pair-grid";
import { ShoePicture } from "@/components/shoe-art";
import { ErrorAlert } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { SelectField, TextArea, TextField } from "@/components/ui/field";
import { formatNumber } from "@/lib/format";
import { formatMoney, parseMoney, parsePairs } from "@/lib/money";
import { fromPoisha, toPoisha } from "@/lib/poisha";
import { sumBill } from "@/modules/purchasing/math";
import { PAYMENT_METHODS, type Method } from "@/modules/purchasing/methods";
import { findShoes, storePurchase } from "@/modules/purchasing/purchase.actions";
import type { OrderShoe } from "@/modules/purchasing/shoes";
import type { ErrorKey } from "@/modules/system/result";
import { SupplierDialog } from "../suppliers/supplier-dialog";

export type PurchaseLists = {
  suppliers: { id: string; name: string }[];
  cartons: { id: string; name: string; chartId: string; pairs: Record<string, number> }[];
  charts: ChartOption[];
  today: string;
  seesDue: boolean;
  pays: boolean;
  receives: boolean;
  addsCartons: boolean;
};

export type PurchaseValues = {
  id: string | null;
  supplierId: string;
  date: string;
  reference: string;
  discount: string;
  vat: string;
  transport: string;
  transportInBill: boolean;
  note: string;
  shoes: { shoe: OrderShoe; cost: string; pairs: Record<string, number> }[];
  /** Lines whose shoe is deleted for good. They stay and count in the total. */
  gone: { name: string; pairs: number; unitCost: string }[];
};

type Entry = { shoe: OrderShoe; cost: string; typed: Record<string, string> };

/** A box with a wrong value counts as zero until it is corrected. */
const poisha = (text: string) => toPoisha(parseMoney(text) ?? "0");

export function PurchaseForm({ lists, purchase }: { lists: PurchaseLists; purchase: PurchaseValues }) {
  const t = useTranslations("purchase");
  const tm = useTranslations("method");
  const tf = useTranslations("form");
  const te = useTranslations("errors");
  const locale = useLocale();
  const router = useRouter();
  const n = (value: number) => formatNumber(value, locale);
  const money = (amount: number) => formatMoney(fromPoisha(amount), locale);

  const [supplierId, setSupplierId] = useState(purchase.supplierId);
  const [entries, setEntries] = useState<Entry[]>(() =>
    purchase.shoes.map(({ shoe, cost, pairs }) => ({
      shoe,
      cost,
      typed: Object.fromEntries(Object.entries(pairs).map(([key, count]) => [key, String(count)])),
    })),
  );
  const [discount, setDiscount] = useState(purchase.discount);
  const [vat, setVat] = useState(purchase.vat);
  const [transport, setTransport] = useState(purchase.transport);
  const [inBill, setInBill] = useState(purchase.transportInBill);
  const [newSupplier, setNewSupplier] = useState(false);
  const [error, setError] = useState<ErrorKey | null>(null);
  const [fields, setFields] = useState<Record<string, ErrorKey>>({});
  const [busy, start] = useTransition();

  const pairsOf = (e: Entry) => Object.values(e.typed).reduce((sum, text) => sum + (parsePairs(text) ?? 0), 0);
  const bill = sumBill({
    lines: [
      ...entries.map((e) => ({ pairs: pairsOf(e), unitCost: poisha(e.cost) })),
      ...purchase.gone.map((g) => ({ pairs: g.pairs, unitCost: toPoisha(g.unitCost) })),
    ],
    discount: poisha(discount),
    vat: poisha(vat),
    transport: poisha(transport),
    transportInBill: inBill,
  });
  const costs = new Set(entries.filter(pairsOf).map((e) => poisha(e.cost)));
  const oneCost = costs.size === 1 && !purchase.gone.length ? [...costs][0] : null;
  const update = (id: string, change: Partial<Entry>) => setEntries((all) => all.map((e) => (e.shoe.id === id ? { ...e, ...change } : e)));

  function submit(form: FormData, receive: boolean) {
    const text = (name: string) => String(form.get(name) ?? "");
    setError(null);
    if (entries.some((e) => Object.values(e.typed).some((v) => parsePairs(v) === null))) {
      setFields({ shoes: "pairsInvalid" });
      setError("checkForm");
      return;
    }
    setFields({});
    start(async () => {
      try {
        const result = await storePurchase(purchase.id, {
          supplierId,
          date: text("date"),
          reference: text("reference"),
          discount,
          vat,
          transport,
          transportInBill: inBill,
          note: text("note"),
          shoes: entries.map((e) => ({
            articleId: e.shoe.id,
            unitCost: e.cost,
            cells: e.shoe.colours.flatMap((c) =>
              e.shoe.sizes.flatMap((s) => {
                const pairs = parsePairs(e.typed[box(c.id, s.id)] ?? "") ?? 0;
                return pairs ? [{ colourId: c.id, sizeId: s.id, pairs }] : [];
              }),
            ),
          })),
          ...(form.has("paid") && {
            paid: { amount: text("paid"), method: text("method") as Method, reference: text("paidReference") },
          }),
        });
        if (result.ok) router.push(`/purchases/${result.id}${receive ? "/receive" : ""}`);
        else {
          setError(result.error);
          setFields(result.fields ?? {});
        }
      } catch {
        setError("network");
      }
    });
  }

  return (
    <>
      <form
        noValidate
        className="flex flex-col gap-4.5"
        // The bar at the bottom shows the total again as soon as something is corrected.
        onChange={() => setError(null)}
        onSubmit={(e) => {
          e.preventDefault();
          const pressed = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
          submit(new FormData(e.currentTarget), pressed?.value === "receive");
        }}
      >
        <Card>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div className="flex items-end gap-2">
              <div className="min-w-0 flex-1">
                <SelectField
                  label={t("supplier")}
                  value={supplierId}
                  onChange={(e) => setSupplierId(e.target.value)}
                  error={fields.supplierId}
                  required
                >
                  <option value="" disabled>
                    {t("chooseSupplier")}
                  </option>
                  {lists.suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </SelectField>
              </div>
              <Button size="icon" aria-label={t("newSupplier")} title={t("newSupplier")} onClick={() => setNewSupplier(true)}>
                <Plus size={20} aria-hidden />
              </Button>
            </div>
            <TextField label={t("date")} name="date" type="date" max={lists.today} defaultValue={purchase.date} error={fields.date} />
            <TextField label={t("reference")} name="reference" defaultValue={purchase.reference} autoComplete="off" />
          </div>
        </Card>

        <Card title={t("shoes")}>
          <ShoeFinder chosen={entries.map((e) => e.shoe.id)} onAdd={(shoe) => setEntries((all) => [...all, { shoe, cost: shoe.lastCost, typed: {} }])} />
          {!entries.length && !purchase.gone.length && <p className="text-muted">{t("noShoes")}</p>}
          {entries.map((e) => (
            <ShoeEntry
              key={e.shoe.id}
              entry={e}
              lists={lists}
              error={fields[`cost.${e.shoe.id}`]}
              onChange={(change) => update(e.shoe.id, change)}
              onRemove={() => setEntries((all) => all.filter((x) => x.shoe.id !== e.shoe.id))}
            />
          ))}
          {purchase.gone.map((g, i) => (
            <p key={i} className="border-t border-line pt-4">
              {t("gone", { name: g.name })} <strong className="tabular-nums">{n(g.pairs)}</strong>
            </p>
          ))}
          {fields.shoes && <p className="font-medium text-danger">{te(fields.shoes)}</p>}
        </Card>

        <div className="grid items-start gap-4.5 lg:grid-cols-2">
          <Card title={t("costs")}>
            <div className="grid gap-4 sm:grid-cols-3">
              <MoneyField label={t("discount")} value={discount} onChange={(e) => setDiscount(e.target.value)} error={fields.discount} />
              <MoneyField label={t("vat")} value={vat} onChange={(e) => setVat(e.target.value)} error={fields.vat} />
              <MoneyField label={t("transport")} value={transport} onChange={(e) => setTransport(e.target.value)} error={fields.transport} />
            </div>
            {transport.trim() && (
              <div>
                <label className="flex min-h-11 items-center gap-3 font-semibold">
                  <input type="checkbox" checked={inBill} onChange={(e) => setInBill(e.target.checked)} />
                  {t("transportInBill")}
                </label>
                {!inBill && <p className="text-sm text-muted">{t("transportOwn")}</p>}
              </div>
            )}
            <dl className="flex flex-col gap-1.5 border-t border-line pt-4 tabular-nums" aria-live="polite">
              <div className="flex justify-between gap-4">
                <dt className="text-muted">{t("subtotal")}</dt>
                <dd>{money(bill.subtotal)}</dd>
              </div>
              <div className="flex items-baseline justify-between gap-4 font-bold">
                <dt>{t("total")}</dt>
                <dd className="text-2xl">{money(bill.total)}</dd>
              </div>
            </dl>
            {bill.pairs > 0 && (
              <p className="text-muted">{oneCost === null ? t("landedMixed") : t("landed", { cost: money(bill.landed(oneCost)) })}</p>
            )}
          </Card>
          <Card>
            {!purchase.id && lists.pays && (
              <div className="grid gap-4 sm:grid-cols-2">
                <MoneyField label={t("paid")} name="paid" hint={t("paidHint")} error={fields.paid} />
                <SelectField label={t("method")} name="method" defaultValue="cash">
                  {PAYMENT_METHODS.map((m) => (
                    <option key={m} value={m}>
                      {tm(m)}
                    </option>
                  ))}
                </SelectField>
                <PaidReference />
              </div>
            )}
            <TextArea label={t("note")} name="note" rows={2} defaultValue={purchase.note} />
          </Card>
        </div>

        <div className="sticky bottom-0 z-10 -mx-4 -mb-4 flex flex-wrap items-center justify-end gap-3 border-t border-line bg-bg px-4 py-3 md:-mx-6 md:-mb-5 md:px-6">
          <div className="mr-auto">
            <ErrorAlert error={error} />
            {!error && (
              <p role="status" className="text-lg font-bold tabular-nums">
                {t("summary", { pairs: bill.pairs, total: money(bill.total) })}
              </p>
            )}
          </div>
          <Link href={purchase.id ? `/purchases/${purchase.id}` : "/purchases"} className={buttonVariants()}>
            {tf("cancel")}
          </Link>
          {purchase.id ? (
            <Button type="submit" variant="accent" disabled={busy} className="min-w-32">
              {tf("save")}
            </Button>
          ) : (
            <>
              <Button type="submit" variant={lists.receives ? "outline" : "accent"} disabled={busy}>
                {t("saveOrder")}
              </Button>
              {lists.receives && (
                <Button type="submit" value="receive" variant="accent" disabled={busy}>
                  {t("saveReceive")}
                </Button>
              )}
            </>
          )}
        </div>
      </form>
      {newSupplier && (
        <SupplierDialog
          seesDue={lists.seesDue}
          onClose={() => setNewSupplier(false)}
          onSaved={(id) => {
            setSupplierId(id);
            setNewSupplier(false);
          }}
        />
      )}
    </>
  );
}

function PaidReference() {
  const t = useTranslations("suppliers");
  return (
    <div className="sm:col-span-2">
      <TextField label={t("reference")} name="paidReference" autoComplete="off" />
    </div>
  );
}

/** Search box with results. A scanned barcode puts its shoe on the list at once. */
function ShoeFinder({ chosen, onAdd }: { chosen: string[]; onAdd: (shoe: OrderShoe) => void }) {
  const t = useTranslations("purchase");
  const [q, setQ] = useState("");
  const [found, setFound] = useState<OrderShoe[] | null>(null);
  const [error, setError] = useState<ErrorKey | null>(null);
  const [busy, start] = useTransition();

  function find() {
    setError(null);
    start(async () => {
      try {
        const result = await findShoes(q);
        if (!result.ok) return setError(result.error);
        const [only] = result.shoes;
        if (q.trim() && result.shoes.length === 1 && !chosen.includes(only.id)) {
          onAdd(only);
          setFound(null);
          setQ("");
        } else setFound(result.shoes);
      } catch {
        setError("network");
      }
    });
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end gap-2">
        <div className="max-w-xl min-w-0 flex-[1_1_280px]">
          <TextField
            label={t("find")}
            type="search"
            value={q}
            autoComplete="off"
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              e.preventDefault();
              find();
            }}
          />
        </div>
        <Button onClick={find} disabled={busy}>
          <Search size={19} aria-hidden />
          {t("findButton")}
        </Button>
        {/* A new tab, so the purchase on this page is not lost. */}
        <a href="/shoes/new" target="_blank" rel="noreferrer" className={buttonVariants({ variant: "ghost" })}>
          {t("newShoe")}
        </a>
      </div>
      <ErrorAlert error={error} />
      {found && !found.length && <p className="text-muted">{t("notFound")}</p>}
      {found && found.length > 0 && (
        <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {found.map((shoe) => {
            const on = chosen.includes(shoe.id);
            return (
              <li key={shoe.id}>
                <button
                  type="button"
                  disabled={on}
                  aria-label={t("addShoe", { name: shoe.name })}
                  onClick={() => {
                    onAdd(shoe);
                    setFound(null);
                    setQ("");
                  }}
                  className="flex w-full items-center gap-3 rounded-control border border-line p-2 text-left transition-colors hover:bg-surface-2 disabled:opacity-60"
                >
                  <ShoePicture photo={shoe.photo} shape={shoe.shape} hex={shoe.colours[0]?.hex ?? "#8a919e"} className="w-18" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{shoe.name}</span>
                    <span className="block text-sm text-muted tabular-nums">{on ? t("added") : shoe.number}</span>
                  </span>
                  {!on && <Plus size={20} aria-hidden className="shrink-0" />}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

type EntryProps = { entry: Entry; lists: PurchaseLists; error?: ErrorKey; onChange: (change: Partial<Entry>) => void; onRemove: () => void };

function ShoeEntry({ entry: { shoe, cost, typed }, lists, error, onChange, onRemove }: EntryProps) {
  const t = useTranslations("purchase");
  const ts = useTranslations("shoe");
  const locale = useLocale();
  const sets = lists.cartons.filter((c) => c.chartId === shoe.chartId);
  const [setId, setSetId] = useState(sets[0]?.id ?? "");
  const [colourId, setColourId] = useState(shoe.colours[0]?.id ?? "");
  const [count, setCount] = useState("");
  const [adding, setAdding] = useState(false);

  const carton = sets.find((c) => c.id === setId) ?? sets[0];
  const cartons = parsePairs(count) ?? 0;
  const pairs = carton ? cartons * Object.values(carton.pairs).reduce((a, b) => a + b, 0) : 0;

  /** "3 cartons, Black" puts 36 pairs in the right sizes (PRD PUR-03). */
  function addCartons() {
    if (!carton || !pairs) return;
    const next = { ...typed };
    for (const [sizeId, each] of Object.entries(carton.pairs)) {
      const key = box(colourId, sizeId);
      next[key] = String((parsePairs(next[key] ?? "") ?? 0) + each * cartons);
    }
    onChange({ typed: next });
    setCount("");
  }

  return (
    <section aria-label={shoe.name} className="flex flex-col gap-4 border-t border-line pt-4">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <ShoePicture photo={shoe.photo} shape={shoe.shape} hex={shoe.colours[0]?.hex ?? "#8a919e"} />
        <div className="mr-auto">
          <h3 className="text-lg leading-tight font-bold">{shoe.name}</h3>
          <p className="text-muted tabular-nums">{shoe.number}</p>
        </div>
        <div className="w-44">
          <MoneyField label={t("unitCost")} value={cost} onChange={(e) => onChange({ cost: e.target.value })} error={error} />
        </div>
        <Button variant="ghost" size="icon" aria-label={t("removeShoe", { name: shoe.name })} title={t("removeShoe", { name: shoe.name })} onClick={onRemove}>
          <X size={20} aria-hidden />
        </Button>
      </div>

      <div className="flex flex-wrap items-end gap-3 rounded-control bg-surface-2 p-4">
        {sets.length > 0 ? (
          <>
            <div className="w-52">
              <SelectField label={t("carton")} value={carton?.id} onChange={(e) => setSetId(e.target.value)}>
                {sets.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </SelectField>
            </div>
            <div className="w-40">
              <SelectField label={t("colour")} value={colourId} onChange={(e) => setColourId(e.target.value)}>
                {shoe.colours.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </SelectField>
            </div>
            <div className="w-24">
              <TextField
                label={t("cartons")}
                inputMode="numeric"
                value={count}
                autoComplete="off"
                className="text-center text-lg font-semibold tabular-nums"
                onChange={(e) => setCount(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key !== "Enter") return;
                  e.preventDefault();
                  addCartons();
                }}
              />
            </div>
            <Button variant="primary" disabled={!pairs} onClick={addCartons}>
              {t("addCartons", { pairs })}
            </Button>
          </>
        ) : (
          <p className="mr-auto self-center">{t("noCartons")}</p>
        )}
        {lists.addsCartons && (
          <Button onClick={() => setAdding(true)}>
            <Plus size={18} aria-hidden />
            {t("newCarton")}
          </Button>
        )}
      </div>

      <PairGrid
        title={t("gridTitle")}
        totalLabel={ts("rowTotal")}
        colours={shoe.colours}
        sizes={shoe.sizes}
        valueOf={(key) => typed[key] ?? ""}
        onChange={(key, text) => onChange({ typed: { ...typed, [key]: text } })}
        labelOf={(colour, size) => `${shoe.name}, ${ts("cell", { colour, size })}`}
        noteOf={(key) => <span title={t("inShop", { pairs: formatNumber(shoe.stock[key] ?? 0, locale) })}>{formatNumber(shoe.stock[key] ?? 0, locale)}</span>}
      />
      <p className="-mt-2 text-sm text-muted">{t("smallNumber")}</p>

      {adding && (
        <ListItemDialog
          entity="sizeRun"
          charts={lists.charts.filter((c) => c.id === shoe.chartId)}
          onClose={() => setAdding(false)}
          onSaved={(id) => {
            setSetId(id);
            setAdding(false);
          }}
        />
      )}
    </section>
  );
}
