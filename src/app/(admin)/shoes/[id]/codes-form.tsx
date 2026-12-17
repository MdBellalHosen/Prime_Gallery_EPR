"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState, useTransition, type ComponentProps } from "react";
import { Swatch } from "@/components/shoe-art";
import { ErrorAlert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { formatNumber } from "@/lib/format";
import { saveVariants } from "@/modules/catalog/article.actions";
import type { ErrorKey } from "@/modules/system/result";

type Row = {
  /** The low-stock number of the category, used while its own box is empty. */
  level: number;
  id: string;
  colour: string;
  hex: string;
  size: string;
  pairs: number;
  sku: string;
  barcode: string;
  salePrice: string;
  reorderLevel: string;
};

const FIELDS = [
  ["sku", "w-52"],
  ["barcode", "w-44"],
  ["salePrice", "w-28 text-right"],
  ["reorderLevel", "w-20 text-center"],
] as const;

/** Folded by default: most shoes never need it. */
export function CodesForm({ articleId, rows }: { articleId: string; rows: Row[] }) {
  const t = useTranslations("shoe");
  const locale = useLocale();
  const [error, setError] = useState<ErrorKey | null>(null);
  const [fields, setFields] = useState<Record<string, ErrorKey>>({});
  const [saved, setSaved] = useState(false);
  const [busy, start] = useTransition();
  const title = { sku: t("sku"), barcode: t("barcode"), salePrice: t("ownPrice"), reorderLevel: t("lowAt") };

  return (
    <details className="rounded-card bg-surface p-5 sm:p-6">
      <summary className="cursor-pointer text-xl font-bold">{t("codes")}</summary>
      <form
        noValidate
        className="mt-2 flex flex-col gap-4"
        onChange={() => setSaved(false)}
        onSubmit={(e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          const text = (id: string, name: string) => String(form.get(`${id}.${name}`) ?? "");
          setError(null);
          setFields({});
          start(async () => {
            try {
              const result = await saveVariants(
                articleId,
                rows.map((r) => ({
                  id: r.id,
                  sku: text(r.id, "sku"),
                  barcode: text(r.id, "barcode"),
                  salePrice: text(r.id, "salePrice"),
                  reorderLevel: text(r.id, "reorderLevel"),
                })),
              );
              setSaved(result.ok);
              if (!result.ok) {
                setError(result.error);
                setFields(result.fields ?? {});
              }
            } catch {
              setError("network");
            }
          });
        }}
      >
        <p className="text-muted">{t("codesHint")}</p>
        <div className="overflow-x-auto">
          <table className="border-separate border-spacing-0">
            <thead>
              <tr className="text-left text-muted [&>th]:py-2 [&>th]:pr-3 [&>th]:font-medium">
                <th scope="col">{t("size")}</th>
                <th scope="col" className="text-right">
                  {t("pairs")}
                </th>
                {FIELDS.map(([name]) => (
                  <th key={name} scope="col">
                    {title[name]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="[&>*]:border-t [&>*]:border-line [&>*]:py-1.5 [&>*]:pr-3 [&>*]:align-top">
                  <th scope="row" className="text-left whitespace-nowrap">
                    <span className="flex min-h-11 items-center gap-2.5">
                      <Swatch hex={r.hex} />
                      <span className="font-normal">{r.colour}</span>
                      <strong className="text-lg tabular-nums">{r.size}</strong>
                    </span>
                  </th>
                  <td className="text-right tabular-nums">
                    <span className="grid min-h-11 place-items-center justify-end">{formatNumber(r.pairs, locale)}</span>
                  </td>
                  {FIELDS.map(([name, width]) => (
                    <td key={name}>
                      <Cell
                        name={`${r.id}.${name}`}
                        defaultValue={r[name]}
                        error={fields[`${r.id}.${name}`]}
                        aria-label={t("fieldOf", { field: title[name], colour: r.colour, size: r.size })}
                        placeholder={name === "reorderLevel" ? formatNumber(r.level, locale) : undefined}
                        className={width}
                        // A scanner presses Enter after the code. That must not save the form.
                        onKeyDown={(e) => {
                          if (e.key === "Enter") e.preventDefault();
                        }}
                        onFocus={(e) => e.target.select()}
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <ErrorAlert error={error} />
        <div className="flex items-center justify-end gap-4">
          <p role="status" className="font-semibold text-success">
            {saved && t("saved")}
          </p>
          <Button type="submit" variant="primary" disabled={busy}>
            {t("saveCodes")}
          </Button>
        </div>
      </form>
    </details>
  );
}

function Cell({ error, className, ...props }: ComponentProps<"input"> & { error?: ErrorKey }) {
  const t = useTranslations("errors");
  return (
    <>
      <input
        autoComplete="off"
        aria-invalid={error ? true : undefined}
        className={`min-h-11 rounded-box border border-input bg-surface px-2.5 tabular-nums aria-invalid:border-danger ${className}`}
        {...props}
      />
      {error && <p className="max-w-52 text-sm font-medium text-danger">{t(error)}</p>}
    </>
  );
}
