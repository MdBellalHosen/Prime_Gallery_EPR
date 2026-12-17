"use client";

import { Check, Plus, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { ErrorAlert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { TextField } from "@/components/ui/field";
import { formatMoney, parseMoney } from "@/lib/money";
import { fromPoisha, toPoisha } from "@/lib/poisha";
import { cn } from "@/lib/utils";
import type { Method } from "@/modules/purchasing/methods";
import type { SaleInput, SellFailure } from "@/modules/selling/pos.actions";
import type { ReceiptData } from "@/modules/selling/receipt";
import type { PosSetup } from "./types";

type Part = { method: Method; amount: string; reference: string };
type Payments = Pick<SaleInput, "payments" | "cashReceived">;
type Props = {
  total: number;
  setup: PosSetup;
  pay: (p: Payments) => Promise<{ ok: true; receipt: ReceiptData } | SellFailure>;
  onSold: (receipt: ReceiptData) => void;
  onFailed: (failure: SellFailure) => void;
  onClose: () => void;
};

/** Amounts people often hand over: the next 100, 500 and 1,000. */
function quickNotes(amount: number) {
  const up = (note: number) => Math.ceil(amount / (note * 100)) * note * 100;
  return [...new Set([up(100), up(500), up(1000)])].filter((x) => x > amount);
}

export function PaymentDialog({ total, setup, pay, onSold, onFailed, onClose }: Props) {
  const t = useTranslations("pos");
  const tm = useTranslations("method");
  const te = useTranslations("errors");
  const locale = useLocale();
  const money = (amount: number) => formatMoney(fromPoisha(amount), locale);
  const [parts, setParts] = useState<Part[]>([{ method: setup.methods[0], amount: "", reference: "" }]);
  const [received, setReceived] = useState("");
  const [checked, setChecked] = useState(!setup.pairCheck);
  const [tried, setTried] = useState(false);
  const [failure, setFailure] = useState<SellFailure | null>(null);
  const [busy, start] = useTransition();

  const typed = parts.slice(0, -1).map((p) => toPoisha(parseMoney(p.amount) ?? "0"));
  const rest = total - typed.reduce((sum, x) => sum + x, 0);
  // The last method always takes what is left, so the amounts cannot fail to add up.
  const amounts = [...typed, rest];
  const cashAt = parts.findIndex((p) => p.method === "cash");
  const cash = cashAt < 0 ? 0 : amounts[cashAt];
  const got = received.trim() ? parseMoney(received) : null;
  const receivedPoisha = received.trim() ? (got === null ? null : toPoisha(got)) : cash;
  const short = cash > 0 && receivedPoisha !== null && receivedPoisha < cash;
  const amountsOk = total === 0 || (amounts.every((x) => x > 0) && parts.slice(0, -1).every((p) => parseMoney(p.amount) !== null));
  const needsReference = (p: Part) => setup.referenceMethods.includes(p.method) && !p.reference.trim();
  const ready = checked && amountsOk && !short && receivedPoisha !== null;
  const free = setup.methods.filter((m) => !parts.some((p) => p.method === m));
  const change = (at: number, next: Partial<Part>) => {
    setFailure(null);
    setParts(parts.map((p, i) => (i === at ? { ...p, ...next } : p)));
  };

  function submit() {
    setTried(true);
    if (!ready || parts.some(needsReference) || busy) return;
    setFailure(null);
    start(async () => {
      try {
        const result = await pay({
          payments: total === 0 ? [] : parts.map((p, i) => ({ method: p.method, amount: amounts[i], reference: p.reference.trim() || null })),
          cashReceived: cash > 0 ? receivedPoisha : null,
        });
        if (result.ok) onSold(result.receipt);
        else if (["soldOut", "shoeGone", "priceChanged", "approvalNeeded", "noShift"].includes(result.error)) onFailed(result);
        else setFailure(result);
      } catch {
        // The answer was lost. Pressing again is safe: the same bill is never sold twice.
        setFailure({ ok: false, error: "network" });
      }
    });
  }

  return (
    <Dialog open onClose={onClose} title={t("payment")}>
      <form
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <p className="text-5xl leading-none font-bold tabular-nums">{money(total)}</p>
        {setup.pairCheck && (
          <label
            className={cn(
              "flex min-h-13 items-center gap-3 rounded-control border px-4 py-2 font-semibold",
              checked ? "border-success text-success" : tried ? "animate-shake border-danger" : "border-input",
            )}
          >
            <input type="checkbox" autoFocus checked={checked} onChange={(e) => setChecked(e.target.checked)} />
            {t("pairCheck")}
          </label>
        )}
        {total > 0 &&
          parts.map((p, i) => (
            <div key={i} className={cn("flex flex-col gap-3", parts.length > 1 && "rounded-control bg-surface-2 p-3.5")}>
              {i === 0 && parts.length === 1 ? (
                <div role="group" aria-label={t("method")} className="grid grid-cols-3 gap-2">
                  {setup.methods.map((m) => (
                    <button
                      key={m}
                      type="button"
                      aria-pressed={p.method === m}
                      onClick={() => change(0, { method: m, reference: "" })}
                      className={cn("min-h-12 rounded-control border px-2 font-semibold", p.method === m ? "border-primary bg-primary text-on-primary" : "border-input hover:bg-surface-2")}
                    >
                      {tm(m)}
                    </button>
                  ))}
                </div>
              ) : (
                <div className="flex items-end gap-2">
                  <div className="min-w-0 flex-1">
                    <TextField
                      label={t("amountOf", { method: tm(p.method) })}
                      inputMode="decimal"
                      autoComplete="off"
                      readOnly={i === parts.length - 1}
                      value={i === parts.length - 1 ? (rest > 0 ? fromPoisha(rest).replace(/\.00$/, "") : "0") : p.amount}
                      onChange={(e) => change(i, { amount: e.target.value })}
                      className="text-xl font-bold tabular-nums read-only:border-transparent read-only:bg-transparent"
                    />
                  </div>
                  <Button variant="ghost" size="icon" aria-label={t("removeMethod", { method: tm(p.method) })} onClick={() => setParts(parts.filter((_, x) => x !== i))}>
                    <X size={20} aria-hidden />
                  </Button>
                </div>
              )}
              {setup.referenceMethods.includes(p.method) && (
                <TextField
                  label={t("reference")}
                  value={p.reference}
                  autoComplete="off"
                  onChange={(e) => change(i, { reference: e.target.value })}
                  error={tried && needsReference(p) ? "referenceNeeded" : undefined}
                />
              )}
            </div>
          ))}
        {total > 0 && free.length > 0 && parts.length < 3 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-muted">{t("splitPay")}</span>
            {free.map((m) => (
              <Button key={m} className="min-h-11 px-3" aria-label={`${t("addMethod")} ${tm(m)}`} onClick={() => setParts([...parts, { method: m, amount: "", reference: "" }])}>
                <Plus size={16} aria-hidden />
                {tm(m)}
              </Button>
            ))}
          </div>
        )}
        {cash > 0 && (
          <div className="flex flex-col gap-2.5">
            <TextField
              autoFocus={!setup.pairCheck}
              label={t("received")}
              inputMode="decimal"
              autoComplete="off"
              value={received}
              placeholder={money(cash)}
              onChange={(e) => {
                setFailure(null);
                setReceived(e.target.value);
              }}
              error={received.trim() && got === null ? "moneyInvalid" : undefined}
              className="min-h-13 text-2xl font-bold tabular-nums"
            />
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => setReceived("")}>{t("exact")}</Button>
              {quickNotes(cash).map((x) => (
                <Button key={x} onClick={() => setReceived(String(x / 100))}>
                  {money(x)}
                </Button>
              ))}
            </div>
          </div>
        )}
        <div role="status" className="text-xl font-bold tabular-nums empty:hidden">
          {short && <p className="text-danger">{`${t("missing")}: ${money(cash - receivedPoisha!)}`}</p>}
          {!short && cash > 0 && receivedPoisha !== null && receivedPoisha > cash && <p className="text-success">{`${t("change")}: ${money(receivedPoisha - cash)}`}</p>}
          {!amountsOk && (tried || parts.slice(0, -1).every((p) => p.amount.trim())) && <p className="text-base font-medium text-danger">{te("paymentWrong")}</p>}
        </div>
        <ErrorAlert error={failure?.error} />
        <Button type="submit" variant="accent" size="large" disabled={busy || !ready}>
          {t("finish")}
        </Button>
      </form>
    </Dialog>
  );
}

/** The box closes, then a tick (PRD 9.5). */
export function SoldDialog({ receipt, onPrint, onNext }: { receipt: ReceiptData; onPrint: () => void; onNext: () => void }) {
  const t = useTranslations("pos");
  const locale = useLocale();
  const money = (amount: number) => formatMoney(fromPoisha(amount), locale);
  return (
    <Dialog open onClose={onNext} title={t("done")}>
      <div className="flex flex-col items-center gap-5 text-center">
        <div aria-hidden className="relative w-32 pt-4">
          <div className="relative z-10 -mx-1.5 h-6 origin-bottom-left animate-lid rounded-t-box bg-accent" />
          <div className="grid h-20 place-items-center rounded-b-box bg-box">
            <Check size={44} strokeWidth={3} className="animate-tick text-success" />
          </div>
        </div>
        <div className="tabular-nums">
          <p className="text-muted">{receipt.number}</p>
          <p className="text-3xl font-bold">{money(receipt.total)}</p>
        </div>
        {receipt.change > 0 && (
          <p className="w-full rounded-control bg-surface-2 py-4 tabular-nums">
            <span className="block text-muted">{t("change")}</span>
            <strong className="text-5xl leading-tight text-success">{money(receipt.change)}</strong>
          </p>
        )}
        <div className="flex w-full flex-wrap justify-center gap-2.5">
          <Button size="large" onClick={onPrint}>
            {t("print")}
          </Button>
          <Button autoFocus variant="accent" size="large" onClick={onNext}>
            {t("next")}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
