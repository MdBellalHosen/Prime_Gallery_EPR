"use client";

import { Plus } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";
import { ListItemDialog } from "@/components/list-item-dialog";
import { Swatch } from "@/components/shoe-art";
import { ErrorAlert } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { SelectField, TextArea, TextField } from "@/components/ui/field";
import { formatNumber } from "@/lib/format";
import { parsePairs } from "@/lib/money";
import { cn } from "@/lib/utils";
import { saveArticle, type ArticleInput } from "@/modules/catalog/article.actions";
import { GENDER_CHART, GENDERS, type Gender } from "@/modules/catalog/list-kinds";
import type { ErrorKey } from "@/modules/system/result";

type Option = { id: string; name: string };
export type FormLists = {
  categories: (Option & { children: Option[] })[];
  brands: Option[];
  colours: (Option & { hex: string })[];
  charts: (Option & { nameEn: string; sizes: { id: string; label: string }[] })[];
  material: Option[];
  sole: Option[];
  occasion: Option[];
  season: Option[];
  seesCost: boolean;
  editsStock: boolean;
};

export type ShoeValues = {
  id: string | null;
  number: string;
  nameEn: string;
  nameBn: string;
  gender: Gender;
  categoryId: string;
  brandId: string;
  sizeChartId: string;
  materialId: string;
  soleId: string;
  occasionId: string;
  seasonId: string;
  heelHeight: string;
  purchasePrice?: string;
  mrp: string;
  salePrice: string;
  minPrice: string;
  note: string;
  active: boolean;
  colourIds: string[];
  sizeIds: string[];
  /** Pairs now in stock, by `colourId|sizeId`. */
  stock: Record<string, number>;
};

const box = (colourId: string, sizeId: string) => `${colourId}|${sizeId}`;
const chip = (on: boolean) =>
  cn(
    "inline-flex min-h-11 items-center gap-2 rounded-control border px-3 font-medium transition-colors",
    on ? "border-primary bg-surface-2 ring-1 ring-primary" : "border-input hover:bg-surface-2",
  );

export function ShoeForm({ lists, shoe }: { lists: FormLists; shoe: ShoeValues }) {
  const t = useTranslations("shoe");
  const tg = useTranslations("gender");
  const tf = useTranslations("form");
  const te = useTranslations("errors");
  const locale = useLocale();
  const router = useRouter();
  const n = (value: number) => formatNumber(value, locale);

  const [gender, setGender] = useState(shoe.gender);
  const [brandId, setBrandId] = useState(shoe.brandId);
  const [chartId, setChartId] = useState(shoe.sizeChartId);
  const [chartChosen, setChartChosen] = useState(Boolean(shoe.id || shoe.sizeIds.length));
  const [colourIds, setColourIds] = useState(shoe.colourIds);
  const [offSizes, setOffSizes] = useState<ReadonlySet<string>>(
    () =>
      new Set(
        shoe.sizeIds.length
          ? lists.charts.find((c) => c.id === shoe.sizeChartId)?.sizes.map((s) => s.id).filter((s) => !shoe.sizeIds.includes(s))
          : [],
      ),
  );
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [fill, setFill] = useState("");
  const [dialog, setDialog] = useState<"colour" | "brand" | null>(null);
  const [error, setError] = useState<ErrorKey | null>(null);
  const [fields, setFields] = useState<Record<string, ErrorKey>>({});
  const [saved, setSaved] = useState(false);
  const [busy, start] = useTransition();

  const chart = lists.charts.find((c) => c.id === chartId);
  const sizes = (chart?.sizes ?? []).filter((s) => !offSizes.has(s.id));
  const colours = colourIds.flatMap((id) => lists.colours.find((c) => c.id === id) ?? []);
  const stockOf = (key: string) => shoe.stock[key] ?? 0;
  const valueOf = (key: string) => typed[key] ?? (key in shoe.stock ? String(shoe.stock[key]) : "");
  const pairsOf = (key: string) => parsePairs(valueOf(key));
  const sum = (keys: string[]) => keys.reduce((total, key) => total + (pairsOf(key) ?? 0), 0);
  const keys = colours.flatMap((c) => sizes.map((s) => box(c.id, s.id)));

  function chooseGender(next: Gender) {
    setGender(next);
    // The matching chart is picked for you, until you pick one yourself.
    const match = lists.charts.find((c) => c.nameEn === GENDER_CHART[next]);
    if (!chartChosen && match) setChartId(match.id);
  }

  function toggle(list: string[], id: string) {
    return list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
  }

  function submit(form: FormData) {
    const text = (name: string) => String(form.get(name) ?? "");
    setError(null);
    setSaved(false);
    if (keys.some((key) => pairsOf(key) === null)) {
      setFields({ cells: "checkForm" });
      setError("checkForm");
      return;
    }
    setFields({});
    const value: ArticleInput = {
      number: text("number"),
      nameEn: text("nameEn"),
      nameBn: text("nameBn"),
      gender,
      brandId,
      categoryId: text("categoryId"),
      sizeChartId: chartId,
      materialId: text("materialId"),
      soleId: text("soleId"),
      occasionId: text("occasionId"),
      seasonId: text("seasonId"),
      heelHeight: text("heelHeight"),
      ...(lists.seesCost && { purchasePrice: text("purchasePrice") }),
      mrp: text("mrp"),
      salePrice: text("salePrice"),
      minPrice: text("minPrice"),
      note: text("note"),
      active: form.has("active"),
      cells: colours.flatMap((c) =>
        sizes.map((s) => {
          const key = box(c.id, s.id);
          return { colourId: c.id, sizeId: s.id, was: stockOf(key), now: pairsOf(key)! };
        }),
      ),
    };
    start(async () => {
      try {
        const result = await saveArticle(shoe.id, value);
        if (!result.ok) {
          setError(result.error);
          setFields(result.fields ?? {});
        } else if (shoe.id) {
          setTyped({});
          setSaved(true);
        } else router.push(`/shoes/${result.id}`);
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
        onChange={() => setSaved(false)}
        onSubmit={(e) => {
          e.preventDefault();
          submit(new FormData(e.currentTarget));
        }}
      >
        <div className="grid items-start gap-4.5 xl:grid-cols-[1.6fr_1fr]">
          <Card title={t("about")}>
            <fieldset>
              <legend className="mb-1.5 font-semibold">{t("group")}</legend>
              <div className="flex flex-wrap gap-2">
                {GENDERS.map((g) => (
                  <label key={g} className={cn(chip(gender === g), "has-focus-visible:outline-3 has-focus-visible:outline-info")}>
                    <input type="radio" name="gender" value={g} checked={gender === g} onChange={() => chooseGender(g)} className="sr-only" />
                    {tg(g)}
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField label={t("nameEn")} name="nameEn" defaultValue={shoe.nameEn} error={fields.nameEn} required />
              <TextField label={t("nameBn")} name="nameBn" defaultValue={shoe.nameBn} error={fields.nameBn} lang="bn" />
              <SelectField label={t("category")} name="categoryId" defaultValue={shoe.categoryId}>
                <option value="">{t("none")}</option>
                {lists.categories.map((c) =>
                  c.children.length ? (
                    <optgroup key={c.id} label={c.name}>
                      {c.children.map((x) => (
                        <option key={x.id} value={x.id}>
                          {x.name}
                        </option>
                      ))}
                    </optgroup>
                  ) : (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ),
                )}
              </SelectField>
              <div className="flex items-end gap-2">
                <div className="min-w-0 flex-1">
                  <SelectField label={t("brand")} value={brandId} onChange={(e) => setBrandId(e.target.value)}>
                    <option value="">{t("none")}</option>
                    <Options list={lists.brands} />
                  </SelectField>
                </div>
                <Button size="icon" aria-label={t("newBrand")} title={t("newBrand")} onClick={() => setDialog("brand")}>
                  <Plus size={20} aria-hidden />
                </Button>
              </div>
              <TextField
                label={t("number")}
                name="number"
                defaultValue={shoe.number}
                hint={shoe.id ? undefined : t("numberHint")}
                error={fields.number}
                autoComplete="off"
              />
            </div>
          </Card>

          <Card title={t("prices")}>
            <div className="grid gap-4 sm:grid-cols-2">
              <Money label={t("salePrice")} name="salePrice" defaultValue={shoe.salePrice} error={fields.salePrice} required />
              <Money label={t("mrp")} name="mrp" defaultValue={shoe.mrp} error={fields.mrp} />
              <Money label={t("minPrice")} name="minPrice" defaultValue={shoe.minPrice} hint={t("minPriceHint")} error={fields.minPrice} />
              {lists.seesCost && (
                <Money
                  label={t("purchasePrice")}
                  name="purchasePrice"
                  defaultValue={shoe.purchasePrice}
                  hint={t("purchaseHint")}
                  error={fields.purchasePrice}
                />
              )}
            </div>
            <label className="flex min-h-11 items-center gap-3 font-semibold">
              <input type="checkbox" name="active" defaultChecked={shoe.active} />
              {t("active")}
            </label>
          </Card>
        </div>

        <Card title={t("grid")} intro={t(lists.editsStock ? "stockHint" : "stockLocked")}>
          <Group label={t("pickColours")}>
            {lists.colours.map((c) => (
              <button
                key={c.id}
                type="button"
                aria-pressed={colourIds.includes(c.id)}
                onClick={() => {
                  setSaved(false);
                  setColourIds(toggle(colourIds, c.id));
                }}
                className={chip(colourIds.includes(c.id))}
              >
                <Swatch hex={c.hex} />
                {c.name}
              </button>
            ))}
            <Button onClick={() => setDialog("colour")} className="border-dashed">
              <Plus size={18} aria-hidden />
              {t("newColour")}
            </Button>
          </Group>
          <div className="flex flex-wrap items-end gap-x-6 gap-y-4">
            <div className="w-56">
              <SelectField
                label={t("chart")}
                value={chartId}
                onChange={(e) => {
                  setChartChosen(true);
                  setChartId(e.target.value);
                }}
                error={fields.sizeChartId}
              >
                <Options list={lists.charts} />
              </SelectField>
            </div>
            <Group label={t("pickSizes")}>
              {(chart?.sizes ?? []).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  aria-pressed={!offSizes.has(s.id)}
                  onClick={() => {
                    const next = new Set(offSizes);
                    if (!next.delete(s.id)) next.add(s.id);
                    setSaved(false);
                    setOffSizes(next);
                  }}
                  className={cn(chip(!offSizes.has(s.id)), "min-w-12 justify-center text-lg font-bold tabular-nums")}
                >
                  {s.label}
                </button>
              ))}
            </Group>
          </div>

          {keys.length > 0 && (
            <div className="flex flex-col gap-3 border-t border-line pt-4">
              <div className="overflow-x-auto pb-1">
                <table className="border-separate border-spacing-0 tabular-nums">
                  <caption className="sr-only">{t("stockNow")}</caption>
                  <thead>
                    <tr>
                      <th scope="col" className="pr-4 text-left font-medium text-muted">
                        {t("stockNow")}
                      </th>
                      {sizes.map((s) => (
                        <th key={s.id} scope="col" className="px-1 pb-1.5 text-xl font-bold">
                          {s.label}
                        </th>
                      ))}
                      <th scope="col" className="pl-4 text-right font-medium text-muted">
                        {t("rowTotal")}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {colours.map((c) => (
                      <tr key={c.id}>
                        <th scope="row" className="py-1 pr-4 text-left font-semibold whitespace-nowrap">
                          <span className="flex items-center gap-2.5">
                            <Swatch hex={c.hex} />
                            {c.name}
                          </span>
                        </th>
                        {sizes.map((s) => {
                          const key = box(c.id, s.id);
                          return (
                            <td key={s.id} className="px-1 py-1">
                              <input
                                inputMode="numeric"
                                aria-label={t("cell", { colour: c.name, size: s.label })}
                                aria-invalid={pairsOf(key) === null || undefined}
                                value={valueOf(key)}
                                placeholder={n(0)}
                                disabled={!lists.editsStock}
                                onFocus={(e) => e.target.select()}
                                onChange={(e) => setTyped({ ...typed, [key]: e.target.value })}
                                className={cn(
                                  "h-12 w-15 rounded-box border bg-surface text-center text-lg font-semibold placeholder:font-normal placeholder:text-muted aria-invalid:border-danger aria-invalid:text-danger disabled:opacity-70",
                                  key in typed && pairsOf(key) !== stockOf(key) ? "border-primary bg-surface-2" : "border-input",
                                )}
                              />
                            </td>
                          );
                        })}
                        <td className="pl-4 text-right text-lg font-bold">{n(sum(sizes.map((s) => box(c.id, s.id))))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
                <p className="mr-auto text-lg font-bold tabular-nums" role="status">
                  {t("summary", { sizes: keys.length, pairs: sum(keys) })}
                </p>
                {lists.editsStock && keys.length > 1 && (
                  <label className="flex items-center gap-2.5 text-muted">
                    {t("fill")}
                    <input
                      inputMode="numeric"
                      value={fill}
                      onChange={(e) => setFill(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
                      className="h-11 w-15 rounded-box border border-input bg-surface text-center text-text"
                    />
                    <Button
                      disabled={!fill.trim() || parsePairs(fill) === null}
                      onClick={() => {
                        setSaved(false);
                        setTyped({ ...typed, ...Object.fromEntries(keys.map((key) => [key, fill])) });
                      }}
                    >
                      {t("fillButton")}
                    </Button>
                  </label>
                )}
              </div>
            </div>
          )}
          {fields.cells && <p className="font-medium text-danger">{te(fields.cells)}</p>}
        </Card>

        <details
          className="group rounded-card bg-surface p-5 sm:p-6"
          open={Boolean(shoe.materialId || shoe.soleId || shoe.occasionId || shoe.seasonId || shoe.heelHeight || shoe.note || fields.heelHeight)}
        >
          <summary className="cursor-pointer text-xl font-bold">{t("more")}</summary>
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {(["material", "sole", "occasion", "season"] as const).map((kind) => (
              <SelectField key={kind} label={t(kind)} name={`${kind}Id`} defaultValue={shoe[`${kind}Id`]}>
                <option value="">{t("none")}</option>
                <Options list={lists[kind]} />
              </SelectField>
            ))}
            <TextField
              label={t("heelHeight")}
              name="heelHeight"
              inputMode="decimal"
              defaultValue={shoe.heelHeight}
              error={fields.heelHeight}
            />
            <div className="sm:col-span-2 lg:col-span-3">
              <TextArea label={t("note")} name="note" rows={2} defaultValue={shoe.note} />
            </div>
          </div>
        </details>

        <div className="sticky bottom-0 z-10 -mx-4 -mb-4 flex flex-wrap items-center justify-end gap-3 border-t border-line bg-bg px-4 py-3 md:-mx-6 md:-mb-5 md:px-6">
          <div className="mr-auto">
            <ErrorAlert error={error} />
            {saved && (
              <p role="status" className="font-semibold text-success">
                {t("saved")}
              </p>
            )}
          </div>
          <Link href="/shoes" className={buttonVariants()}>
            {tf("cancel")}
          </Link>
          <Button type="submit" variant="accent" disabled={busy} className="min-w-32">
            {shoe.id ? tf("save") : t("create")}
          </Button>
        </div>
      </form>

      {dialog && (
        <ListItemDialog
          entity={dialog}
          onClose={() => setDialog(null)}
          onSaved={(id) => {
            if (dialog === "brand") setBrandId(id);
            else setColourIds([...colourIds, id]);
            setDialog(null);
          }}
        />
      )}
    </>
  );
}

function Options({ list }: { list: Option[] }) {
  return list.map((o) => (
    <option key={o.id} value={o.id}>
      {o.name}
    </option>
  ));
}

function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={label} className="min-w-0">
      <p className="mb-1.5 font-semibold">{label}</p>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
}

function Money(props: React.ComponentProps<typeof TextField>) {
  return <TextField inputMode="decimal" autoComplete="off" {...props} className="text-lg font-semibold tabular-nums" />;
}
