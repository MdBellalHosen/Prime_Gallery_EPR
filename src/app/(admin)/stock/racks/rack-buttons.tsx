"use client";

import { Plus } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { ErrorAlert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { TextField } from "@/components/ui/field";
import { formatNumber } from "@/lib/format";
import { parsePairs } from "@/lib/money";
import { rackCodes } from "@/modules/inventory/racks";
import { addRacks, saveRack } from "@/modules/inventory/stock.actions";
import type { ErrorKey, Result } from "@/modules/system/result";

function useForm() {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<ErrorKey | null>(null);
  const [fields, setFields] = useState<Record<string, ErrorKey>>({});
  const [busy, start] = useTransition();
  const run = (work: () => Promise<Result>) => {
    setError(null);
    setFields({});
    start(async () => {
      try {
        const result = await work();
        if (result.ok) setOpen(false);
        else {
          setError(result.error);
          setFields(result.fields ?? {});
        }
      } catch {
        setError("network");
      }
    });
  };
  const show = () => {
    setError(null);
    setFields({});
    setOpen(true);
  };
  return { open, show, close: () => setOpen(false), error, fields, busy, run };
}

export function AddRacks() {
  const t = useTranslations("stock");
  const tf = useTranslations("form");
  const locale = useLocale();
  const form = useForm();
  const [zone, setZone] = useState("Store");
  const [racks, setRacks] = useState("4");
  const [shelves, setShelves] = useState("5");
  const [r, s] = [parsePairs(racks) ?? 0, parsePairs(shelves) ?? 0];
  const codes = zone.trim() && r < 100 && s < 100 ? rackCodes(zone.trim(), r, s) : [];
  const count = formatNumber(codes.length, locale);
  return (
    <>
      <Button variant="primary" onClick={form.show}>
        <Plus size={20} aria-hidden />
        {t("addRacks")}
      </Button>
      <Dialog open={form.open} onClose={form.close} title={t("addRacks")}>
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            form.run(() => addRacks({ zone, racks, shelves }));
          }}
        >
          <TextField label={t("zone")} value={zone} hint={t("zoneHint")} onChange={(e) => setZone(e.target.value)} error={form.fields.zone} autoComplete="off" />
          <div className="grid grid-cols-2 gap-4">
            <TextField label={t("racks")} inputMode="numeric" value={racks} onChange={(e) => setRacks(e.target.value)} error={form.fields.racks} autoComplete="off" />
            <TextField label={t("shelves")} inputMode="numeric" value={shelves} onChange={(e) => setShelves(e.target.value)} error={form.fields.shelves} autoComplete="off" />
          </div>
          {codes.length > 0 && (
            <p role="status" className="rounded-control bg-surface-2 px-4 py-3 font-semibold tabular-nums">
              {codes.length > 1 ? t("racksPreview", { first: codes[0], last: codes.at(-1)!, count }) : t("racksOne", { first: codes[0] })}
            </p>
          )}
          <ErrorAlert error={form.error} />
          <div className="flex justify-end gap-2.5">
            <Button onClick={form.close}>{tf("cancel")}</Button>
            <Button type="submit" variant="accent" disabled={form.busy || !codes.length}>
              {t("addCount", { count })}
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}

export function EditRack({ rack }: { rack: { id: string; code: string; isDefault: boolean } }) {
  const t = useTranslations("stock");
  const tl = useTranslations("list");
  const tf = useTranslations("form");
  const form = useForm();
  return (
    <>
      <Button onClick={form.show} aria-label={t("editRack", { code: rack.code })}>
        {tl("edit")}
      </Button>
      <Dialog open={form.open} onClose={form.close} title={t("editRack", { code: rack.code })}>
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            form.run(() => saveRack(rack.id, { code: String(data.get("code")), isDefault: rack.isDefault || data.has("isDefault") }));
          }}
        >
          <TextField label={t("code")} name="code" defaultValue={rack.code} error={form.fields.code} autoComplete="off" />
          <label className="flex min-h-11 items-center gap-3 font-semibold">
            <input type="checkbox" name="isDefault" defaultChecked={rack.isDefault} disabled={rack.isDefault} />
            {t("isDefault")}
          </label>
          <ErrorAlert error={form.error} />
          <div className="flex justify-end gap-2.5">
            <Button onClick={form.close}>{tf("cancel")}</Button>
            <Button type="submit" variant="accent" disabled={form.busy}>
              {tf("save")}
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}
