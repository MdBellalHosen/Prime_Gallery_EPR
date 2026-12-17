"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState, useTransition } from "react";
import { ErrorAlert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { SelectField, TextField } from "@/components/ui/field";
import { formatTime, toLatinDigits } from "@/lib/format";
import { formatMoney, parseMoney } from "@/lib/money";
import { fromPoisha, toPoisha } from "@/lib/poisha";
import { cn } from "@/lib/utils";
import type { Discount, Need } from "@/modules/selling/math";
import { addCustomer, approvers, findCustomers, testApproval, type PosCustomer } from "@/modules/selling/pos.actions";
import type { ErrorKey } from "@/modules/system/result";
import type { PosSetup } from "./types";

const chip = (on: boolean) =>
  cn("inline-flex min-h-11 flex-1 items-center justify-center rounded-control border px-3 font-semibold", on ? "border-primary bg-surface-2 ring-1 ring-primary" : "border-input");

/** Discount on one line or on the whole bill, in % or taka (PRD POS-10). */
export function DiscountDialog({ title, base, value, onSave, onClose }: { title: string; base: number; value: Discount | null; onSave: (d: Discount | null) => void; onClose: () => void }) {
  const t = useTranslations("pos");
  const locale = useLocale();
  const [kind, setKind] = useState<Discount["kind"]>(value?.kind ?? "percent");
  const [text, setText] = useState(value ? fromPoisha(value.value).replace(/\.?0+$/, "") : "");
  const [error, setError] = useState<ErrorKey>();
  function save() {
    const typed = text.trim() ? parseMoney(text) : "0";
    if (typed === null) return setError("moneyInvalid");
    const amount = toPoisha(typed);
    if (kind === "percent" && amount > 10_000) return setError("percentInvalid");
    if (kind === "amount" && amount > base) return setError("discountHigh");
    onSave(amount ? { kind, value: amount } : null);
  }
  return (
    <Dialog open onClose={onClose} title={title}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <div role="group" aria-label={t("discount")} className="flex gap-2">
          {(["percent", "amount"] as const).map((k) => (
            <button key={k} type="button" aria-pressed={k === kind} onClick={() => setKind(k)} className={chip(k === kind)}>
              {t(k === "percent" ? "percent" : "taka")}
            </button>
          ))}
        </div>
        <TextField
          autoFocus
          label={t(kind === "percent" ? "percent" : "taka")}
          inputMode="decimal"
          autoComplete="off"
          value={text}
          hint={kind === "percent" ? t("discountHint") : formatMoney(fromPoisha(base), locale)}
          error={error}
          onChange={(e) => {
            setText(e.target.value);
            setError(undefined);
          }}
          className="text-2xl font-bold tabular-nums"
        />
        <div className="flex justify-end gap-2.5">
          {value && <Button onClick={() => onSave(null)}>{t("noDiscount")}</Button>}
          <Button type="submit" variant="accent">
            {t("apply")}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

/** Find by mobile or name, or add with both (PRD POS-08). */
export function CustomerDialog({ canAdd, onPick, onClose }: { canAdd: boolean; onPick: (c: PosCustomer | null) => void; onClose: () => void }) {
  const t = useTranslations("pos");
  const tf = useTranslations("form");
  const [q, setQ] = useState("");
  const [found, setFound] = useState<PosCustomer[] | null>(null);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<ErrorKey | null>(null);
  const [fields, setFields] = useState<Record<string, ErrorKey>>({});
  const [busy, start] = useTransition();

  useEffect(() => {
    if (q.trim().length < 2) return;
    let here = true;
    const timer = setTimeout(
      () => findCustomers(q).then((r) => here && setFound(r.ok ? r.customers : []), () => here && setError("network")),
      200,
    );
    return () => {
      here = false;
      clearTimeout(timer);
    };
  }, [q]);

  if (adding)
    return (
      <Dialog open onClose={onClose} title={t("newCustomer")}>
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            const form = new FormData(e.currentTarget);
            setError(null);
            start(async () => {
              try {
                const result = await addCustomer({ name: String(form.get("name")), phone: String(form.get("phone")) });
                if (result.ok) onPick(result.customer);
                else {
                  setError(result.error);
                  setFields(result.fields ?? {});
                }
              } catch {
                setError("network");
              }
            });
          }}
        >
          <TextField autoFocus label={t("name")} name="name" defaultValue={/\d/.test(toLatinDigits(q)) ? "" : q} error={fields.name} autoComplete="off" />
          <TextField label={t("phone")} name="phone" type="tel" inputMode="tel" defaultValue={/\d/.test(toLatinDigits(q)) ? q : ""} error={fields.phone} autoComplete="off" />
          <ErrorAlert error={error} />
          <div className="flex justify-end gap-2.5">
            <Button onClick={() => setAdding(false)}>{tf("cancel")}</Button>
            <Button type="submit" variant="accent" disabled={busy}>
              {tf("save")}
            </Button>
          </div>
        </form>
      </Dialog>
    );
  const shown = q.trim().length < 2 ? null : found;
  return (
    <Dialog open onClose={onClose} title={t("customer")}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (shown?.length === 1) onPick(shown[0]);
        }}
      >
        <TextField autoFocus label={t("findCustomer")} value={q} autoComplete="off" onChange={(e) => setQ(e.target.value)} />
        {shown && shown.length > 0 && (
          <ul className="flex flex-col gap-2">
            {shown.map((c) => (
              <li key={c.id}>
                <button type="button" onClick={() => onPick(c)} className="flex min-h-13 w-full items-center justify-between gap-4 rounded-control border border-line px-4 text-left hover:bg-surface-2">
                  <strong className="font-semibold">{c.name}</strong>
                  <span className="tabular-nums">{c.phone}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {shown && !shown.length && <p className="text-muted">{t("noCustomer")}</p>}
        <ErrorAlert error={error} />
        <div className="flex flex-wrap justify-end gap-2.5">
          <Button onClick={() => onPick(null)}>{t("removeCustomer")}</Button>
          {canAdd && (
            <Button variant="primary" onClick={() => setAdding(true)}>
              {t("newCustomer")}
            </Button>
          )}
        </div>
      </form>
    </Dialog>
  );
}

/** A manager comes to the counter and types a PIN (PRD POS-10, POS-11). */
export function ApprovalDialog({ needs, onApproved, onClose }: { needs: Need[]; onApproved: (a: { userId: string; pin: string }) => void; onClose: () => void }) {
  const t = useTranslations("pos");
  const tf = useTranslations("form");
  const [people, setPeople] = useState<{ id: string; name: string }[] | null>(null);
  const [userId, setUserId] = useState("");
  const [pin, setPin] = useState("");
  const [error, setError] = useState<ErrorKey | null>(null);
  const [busy, start] = useTransition();
  const list = needs.join();
  useEffect(() => {
    let here = true;
    approvers(list.split(",") as Need[]).then(
      (r) => {
        if (!here) return;
        setPeople(r.ok ? r.people : []);
        if (r.ok) setUserId(r.people[0]?.id ?? "");
      },
      () => here && setError("network"),
    );
    return () => {
      here = false;
    };
  }, [list]);
  return (
    <Dialog open onClose={onClose} title={t("approval")}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          setError(null);
          start(async () => {
            try {
              const result = await testApproval({ userId, pin }, needs);
              if (result.ok) onApproved({ userId, pin });
              else {
                setError(result.error);
                setPin("");
              }
            } catch {
              setError("network");
            }
          });
        }}
      >
        <div>
          {needs.includes("discount") && <p>{t("needDiscount")}</p>}
          {needs.includes("belowMinimum") && <p>{t("needMinimum")}</p>}
        </div>
        {people && !people.length ? (
          <p className="font-semibold">{t("noApprover")}</p>
        ) : (
          <>
            <SelectField label={t("approver")} value={userId} onChange={(e) => setUserId(e.target.value)}>
              {(people ?? []).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </SelectField>
            <TextField
              autoFocus
              label={t("pin")}
              type="password"
              inputMode="numeric"
              autoComplete="off"
              maxLength={8}
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              className="text-2xl tracking-[0.3em]"
            />
          </>
        )}
        <ErrorAlert error={error} />
        <div className="flex justify-end gap-2.5">
          <Button onClick={onClose}>{tf("cancel")}</Button>
          <Button type="submit" variant="accent" disabled={busy || !userId || pin.length < 4}>
            {t("approve")}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

export function HeldDialog({ held, blocked, onOpen, onDrop, onClose, error, busy }: { held: PosSetup["held"]; blocked: boolean; onOpen: (id: string) => void; onDrop: (ids: string[]) => void; onClose: () => void; error: ErrorKey | null; busy: boolean }) {
  const t = useTranslations("pos");
  const locale = useLocale();
  return (
    <Dialog open onClose={onClose} title={t("held")}>
      <div className="flex flex-col gap-4">
        {blocked && held.length > 0 && <p className="font-semibold text-warning">{t("billOpen")}</p>}
        {!held.length && <p className="text-muted">{t("noHeld")}</p>}
        <ul className="-my-1">
          {held.map((h) => (
            <li key={h.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line py-3 first:border-t-0">
              <div className="mr-auto">
                <p>
                  <strong>{h.customer ?? h.by}</strong> {[t("pairs", { pairs: h.pairs }), formatMoney(h.total, locale)].join(", ")}
                </p>
                <p className={`text-sm ${h.late ? "text-warning" : "text-muted"}`}>{h.late ? t("heldLate") : t("heldUntil", { time: formatTime(new Date(h.until), locale) })}</p>
                {h.note && <p className="text-sm text-muted">{h.note}</p>}
              </div>
              <Button variant="danger" disabled={busy} onClick={() => onDrop([h.id])}>
                {t("dropHeld")}
              </Button>
              <Button variant="primary" disabled={busy || blocked} onClick={() => onOpen(h.id)}>
                {t("open")}
              </Button>
            </li>
          ))}
        </ul>
        <ErrorAlert error={error} />
        {held.length > 1 && (
          <Button variant="danger" className="self-start" disabled={busy} onClick={() => onDrop(held.map((h) => h.id))}>
            {t("dropAll")}
          </Button>
        )}
      </div>
    </Dialog>
  );
}
