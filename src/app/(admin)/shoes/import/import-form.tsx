"use client";

import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ErrorAlert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { TextField } from "@/components/ui/field";
import { formatNumber } from "@/lib/format";
import { previewImport, runImport, type ImportPreview } from "@/modules/catalog/import.actions";
import { COLUMNS } from "@/modules/catalog/import-sheet";
import type { ErrorKey } from "@/modules/system/result";

export function ImportForm() {
  const t = useTranslations("import");
  const locale = useLocale();
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [error, setError] = useState<ErrorKey | null>(null);
  const [busy, start] = useTransition();
  const n = (value: number) => formatNumber(value, locale);

  const send = (chosen: File) => {
    const form = new FormData();
    form.set("file", chosen);
    return form;
  };

  function check(chosen: File | null) {
    setFile(chosen);
    setPreview(null);
    setError(null);
    if (!chosen) return;
    start(async () => {
      try {
        const result = await previewImport(send(chosen));
        if (result.ok) setPreview(result.preview);
        else setError(result.error);
      } catch {
        setError("network");
      }
    });
  }

  function save() {
    if (!file) return;
    setError(null);
    start(async () => {
      try {
        const result = await runImport(send(file));
        if (result.ok) router.push("/shoes");
        else setError(result.error);
      } catch {
        setError("network");
      }
    });
  }

  return (
    <>
      <Card title={t("step2")} intro={t("step2Why")}>
        <TextField
          label={t("file")}
          type="file"
          accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          className="max-w-xl py-2"
          // An empty value lets you choose the same file again after correcting it.
          onClick={(e) => (e.currentTarget.value = "")}
          onChange={(e) => check(e.target.files?.[0] ?? null)}
        />
        {busy && !preview && <p role="status">{t("checking")}</p>}
        <ErrorAlert error={error} />
      </Card>
      {preview && <Outcome preview={preview} busy={busy} onSave={save} n={n} />}
    </>
  );
}

function Outcome({ preview, busy, onSave, n }: { preview: ImportPreview; busy: boolean; onSave: () => void; n: (v: number) => string }) {
  const t = useTranslations("import");
  const te = useTranslations("sheetError");

  if (preview.missing.length)
    return (
      <Card>
        <p role="alert" className="font-medium text-danger">
          {t("missing", { columns: preview.missing.map((c) => COLUMNS[c]).join(", ") })}
        </p>
      </Card>
    );

  if (preview.errorCount)
    return (
      <Card title={t("errors", { count: preview.errorCount })} intro={t("errorsHint")}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-xl border-separate border-spacing-0">
            <thead>
              <tr className="text-left text-muted [&>th]:py-2 [&>th]:pr-4 [&>th]:font-medium">
                <th scope="col">{t("row")}</th>
                <th scope="col">{t("column")}</th>
                <th scope="col">{t("value")}</th>
                <th scope="col">{t("problem")}</th>
              </tr>
            </thead>
            <tbody>
              {preview.errors.map((e, i) => (
                <tr key={i} className="[&>td]:border-t [&>td]:border-line [&>td]:py-2.5 [&>td]:pr-4">
                  <td className="font-bold tabular-nums">{n(e.row)}</td>
                  <td>{COLUMNS[e.column]}</td>
                  <td className="max-w-60 truncate">{e.value || "–"}</td>
                  <td className="font-medium text-danger">{te(e.key)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {preview.errorCount > preview.errors.length && (
          <p className="text-muted">{t("andMore", { count: n(preview.errorCount - preview.errors.length) })}</p>
        )}
      </Card>
    );

  if (!preview.shoes)
    return (
      <Card>
        <p>{t("empty")}</p>
      </Card>
    );

  return (
    <Card title={t("ready")}>
      <p className="text-xl font-bold tabular-nums">
        {t("summary", { shoes: preview.shoes, sizes: preview.sizes, pairs: preview.pairs })}
      </p>
      {preview.newBrands.length > 0 && <p>{t("newBrands", { names: preview.newBrands.join(", ") })}</p>}
      <Button variant="accent" size="large" disabled={busy} onClick={onSave} className="self-start">
        {t("run", { count: preview.shoes })}
      </Button>
    </Card>
  );
}
