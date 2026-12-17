"use client";

import { Plus, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { ErrorAlert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { SelectField, TextField } from "@/components/ui/field";
import { parsePairs } from "@/lib/money";
import type { ListEntity } from "@/modules/catalog/list-kinds";
import { saveListItem } from "@/modules/catalog/lists.actions";
import type { ErrorKey } from "@/modules/system/result";

type SizeRow = { id: string | null; label: string; uk: string; us: string; cm: string };
export type ListItem = {
  id: string;
  nameEn: string;
  nameBn: string;
  parentId?: string;
  code?: string;
  hex?: string;
  sizes?: SizeRow[];
  level?: string;
  chartId?: string;
  /** Pairs in one carton, by size id. */
  carton?: Record<string, string>;
};
export type ChartOption = { id: string; name: string; sizes: { id: string; label: string }[] };

type Props = {
  entity: ListEntity;
  item?: ListItem;
  /** Main categories to choose from. */
  parents?: { id: string; name: string }[];
  /** Size charts to choose from for a carton set. */
  charts?: ChartOption[];
  onClose: () => void;
  onSaved: (id: string) => void;
};

const SYSTEMS = [
  ["label", "eu"],
  ["uk", "uk"],
  ["us", "us"],
  ["cm", "cm"],
] as const;
const emptySize = (): SizeRow => ({ id: null, label: "", uk: "", us: "", cm: "" });

/** Adds or edits one entry of a managed list. Also opens from the shoe form for a new brand or colour. */
export function ListItemDialog({ entity, item, parents = [], charts = [], onClose, onSaved }: Props) {
  const t = useTranslations("lists");
  const tl = useTranslations("list");
  const tf = useTranslations("form");
  const te = useTranslations("errors");
  const ten = useTranslations("entity");
  const [sizes, setSizes] = useState<SizeRow[]>(item?.sizes ?? [emptySize(), emptySize(), emptySize()]);
  const [chartId, setChartId] = useState(item?.chartId ?? charts[0]?.id ?? "");
  const [carton, setCarton] = useState<Record<string, string>>(item?.carton ?? {});
  const chart = charts.find((c) => c.id === chartId);
  const [error, setError] = useState<ErrorKey | null>(null);
  const [fields, setFields] = useState<Record<string, ErrorKey>>({});
  const [busy, start] = useTransition();

  function submit(form: FormData) {
    const text = (name: string) => String(form.get(name) ?? "");
    setError(null);
    setFields({});
    start(async () => {
      try {
        const result = await saveListItem(entity, item?.id ?? null, {
          nameEn: text("nameEn"),
          nameBn: text("nameBn"),
          ...(entity === "category" && { parentId: text("parentId"), level: text("level") }),
          ...(entity === "sizeRun" && {
            chartId,
            carton: (chart?.sizes ?? []).map((s) => ({ sizeId: s.id, pairs: carton[s.id] ?? "" })),
          }),
          ...(entity === "colour" && { code: text("code"), hex: text("hex") }),
          ...(entity === "sizeChart" && { sizes }),
        });
        if (result.ok) onSaved(result.id);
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
    <Dialog open onClose={onClose} title={item ? tl("editName", { name: item.nameEn }) : t("addTitle", { list: ten(entity) })}>
      <form
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          // The shoe form is around this dialog in React, though not on the page.
          e.stopPropagation();
          submit(new FormData(e.currentTarget));
        }}
        onChange={(e) => e.stopPropagation()}
      >
        <TextField label={t("nameEn")} name="nameEn" defaultValue={item?.nameEn} error={fields.nameEn} autoComplete="off" required />
        <TextField label={t("nameBn")} name="nameBn" defaultValue={item?.nameBn} lang="bn" autoComplete="off" />
        {entity === "category" && (
          <SelectField label={t("main")} name="parentId" defaultValue={item?.parentId ?? ""} error={fields.parentId}>
            <option value="">{t("isMain")}</option>
            {parents
              .filter((p) => p.id !== item?.id)
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
          </SelectField>
        )}
        {entity === "category" && (
          <TextField
            label={t("level")}
            name="level"
            inputMode="numeric"
            defaultValue={item?.level}
            hint={t("levelHint", { level: t("levelMain") })}
            error={fields.level}
            autoComplete="off"
          />
        )}
        {entity === "sizeRun" && (
          <>
            <SelectField label={t("cartonChart")} value={chartId} onChange={(e) => setChartId(e.target.value)} error={fields.chartId}>
              {charts.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </SelectField>
            <div role="group" aria-label={t("oneCarton")} className="flex flex-col gap-2">
              <p className="font-semibold">{t("oneCarton")}</p>
              <div className="flex flex-wrap gap-2">
                {(chart?.sizes ?? []).map((s) => (
                  <label key={s.id} className="flex w-13 flex-col items-center gap-1 text-lg font-bold tabular-nums">
                    {s.label}
                    <input
                      inputMode="numeric"
                      aria-label={t("cartonSize", { size: s.label })}
                      value={carton[s.id] ?? ""}
                      autoComplete="off"
                      onFocus={(e) => e.target.select()}
                      onChange={(e) => setCarton({ ...carton, [s.id]: e.target.value })}
                      className="h-12 w-full rounded-box border border-input bg-surface text-center text-lg font-semibold"
                    />
                  </label>
                ))}
              </div>
              <p role="status" className="font-semibold tabular-nums">
                {t("cartonPairs", { pairs: (chart?.sizes ?? []).reduce((sum, s) => sum + (parsePairs(carton[s.id] ?? "") ?? 0), 0) })}
              </p>
              {fields.carton && <p className="font-medium text-danger">{te(fields.carton)}</p>}
            </div>
          </>
        )}
        {entity === "colour" && (
          <div className="grid grid-cols-2 gap-4">
            <TextField
              label={t("code")}
              name="code"
              defaultValue={item?.code}
              hint={t("codeHint")}
              error={fields.code}
              maxLength={5}
              autoComplete="off"
              className="uppercase"
              required
            />
            <TextField label={t("hex")} name="hex" type="color" defaultValue={item?.hex ?? "#8a919e"} error={fields.hex} className="p-1" />
          </div>
        )}
        {entity === "sizeChart" && (
          <div role="group" aria-label={t("sizeList")} className="flex flex-col gap-2">
            <p className="text-sm text-muted">{t("chartHint")}</p>
            <div className="max-h-[45vh] overflow-y-auto pr-1">
              <div className="grid grid-cols-[repeat(4,minmax(0,1fr))_44px] items-center gap-2 p-1">
                {SYSTEMS.map(([key, title]) => (
                  <span key={key} className="text-center font-semibold">
                    {t(title)}
                  </span>
                ))}
                <span />
                {sizes.map((row, i) => (
                  <SizeInputs
                    key={i}
                    row={row}
                    index={i}
                    onChange={(next) => setSizes(sizes.map((r, j) => (j === i ? next : r)))}
                    onRemove={() => setSizes(sizes.filter((_, j) => j !== i))}
                  />
                ))}
              </div>
            </div>
            {fields.sizes && <p className="font-medium text-danger">{te(fields.sizes)}</p>}
            <Button className="self-start" onClick={() => setSizes([...sizes, emptySize()])}>
              <Plus size={18} aria-hidden />
              {t("addSize")}
            </Button>
          </div>
        )}
        <ErrorAlert error={error} />
        <div className="flex justify-end gap-2.5">
          <Button onClick={onClose}>{tf("cancel")}</Button>
          <Button type="submit" variant="accent" disabled={busy}>
            {tf("save")}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function SizeInputs({ row, index, onChange, onRemove }: { row: SizeRow; index: number; onChange: (row: SizeRow) => void; onRemove: () => void }) {
  const t = useTranslations("lists");
  return (
    <>
      {SYSTEMS.map(([key, title]) => (
        <input
          key={key}
          aria-label={t("sizeField", { system: t(title), row: index + 1 })}
          value={row[key]}
          maxLength={20}
          autoComplete="off"
          onChange={(e) => onChange({ ...row, [key]: e.target.value })}
          className={`min-h-11 w-full rounded-box border border-input bg-surface text-center tabular-nums ${key === "label" ? "text-lg font-bold" : ""}`}
        />
      ))}
      <Button variant="ghost" size="icon" aria-label={t("removeSize", { size: row.label || String(index + 1) })} onClick={onRemove}>
        <X size={18} aria-hidden />
      </Button>
    </>
  );
}
