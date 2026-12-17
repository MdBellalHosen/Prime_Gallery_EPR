"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { ErrorAlert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { TextField } from "@/components/ui/field";
import { formatNumber } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { fromPoisha } from "@/modules/purchasing/math";
import type { ErrorKey } from "@/modules/system/result";
import { CONFIRM_WORD, TRASH_DAYS, type Effects as EffectList, type Plan, type Scope, type TrashEntity } from "@/modules/system/trash-rules";
import { confirmDelete } from "@/modules/system/trash.actions";

type Props = {
  entity: TrashEntity;
  scope: Scope;
  plan: Plan;
  typeWord: boolean;
  onClose: () => void;
  onDeleted: (result: { batchId: string; count: number }) => void;
};

export function DeleteDialog({ entity, scope, plan, typeWord, onClose, onDeleted }: Props) {
  const t = useTranslations("delete");
  const ts = useTranslations("skip");
  const tm = useTranslations("method");
  const locale = useLocale();
  const [word, setWord] = useState("");
  const [error, setError] = useState<ErrorKey | null>(null);
  const [busy, start] = useTransition();
  const count = plan.remove.length;
  const shown = formatNumber(count, locale);
  const days = formatNumber(TRASH_DAYS, locale);
  const single = count === 1;

  function submit() {
    setError(null);
    start(async () => {
      try {
        const result = await confirmDelete(entity, scope, count, word);
        if (result.ok) onDeleted(result);
        else setError(result.error);
      } catch {
        setError("network");
      }
    });
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={!count ? t("titleNone") : single ? t("titleOne", { name: plan.remove[0].label }) : t("title", { count: shown })}
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        {count > 0 && <p>{t(single ? "toTrashOne" : "toTrash", { days })}</p>}
        <Effects effects={plan.effects} />
        {plan.linked.length > 0 && (
          <div>
            <p className="font-semibold">{t("linked")}</p>
            <ul className="mt-1 max-h-40 overflow-y-auto">
              {plan.linked.map(({ label, payment }, i) => (
                <li key={i}>{payment ? `${label}: ${formatMoney(payment.amount, locale)}, ${tm(payment.method)}` : label}</li>
              ))}
            </ul>
          </div>
        )}
        {plan.skipped.length > 0 && (
          <div className="rounded-control bg-surface-2 p-4">
            <p className="font-semibold">{t("skipped", { count: formatNumber(plan.skipped.length, locale) })}</p>
            <ul className="mt-1 max-h-40 overflow-y-auto">
              {plan.skipped.map((row) => (
                <li key={row.id} className="py-0.5">
                  {row.label} <span className="text-muted">{ts(row.reason)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        {count > 0 && typeWord && (
          <TextField
            label={t("typeWord", { word: CONFIRM_WORD })}
            value={word}
            autoComplete="off"
            onChange={(e) => setWord(e.target.value)}
          />
        )}
        <ErrorAlert error={error} />
        <div className="flex flex-wrap justify-end gap-2.5">
          <Button onClick={onClose}>{t("cancel")}</Button>
          {count > 0 && (
            <Button
              type="submit"
              variant="danger"
              disabled={busy || (typeWord && word.trim().toUpperCase() !== CONFIRM_WORD)}
            >
              {single ? t("confirmOne") : t("confirm", { count: shown })}
            </Button>
          )}
        </div>
      </form>
    </Dialog>
  );
}

/** "What will change", before anything is deleted (PRD ADM-04). */
function Effects({ effects }: { effects: EffectList }) {
  const t = useTranslations("delete");
  const locale = useLocale();
  const money = (poisha: number) => ({ amount: formatMoney(fromPoisha(poisha), locale) });
  const lines = [
    effects.stockOut && t("stock", { count: effects.stockOut }),
    effects.stockIn && t("stockIn", { count: effects.stockIn }),
    effects.dueDown && t("dueDown", money(effects.dueDown)),
    effects.dueUp && t("dueUp", money(effects.dueUp)),
    effects.writtenOff && t("writtenOff", money(effects.writtenOff)),
  ].filter(Boolean);
  if (!lines.length) return null;
  return (
    <ul className="font-semibold">
      {lines.map((line) => (
        <li key={String(line)}>{line}</li>
      ))}
    </ul>
  );
}
