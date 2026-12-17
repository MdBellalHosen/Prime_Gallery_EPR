import { getLocale, getTranslations } from "next-intl/server";
import { formatMoney } from "@/lib/money";
import { fromPoisha } from "@/modules/purchasing/math";

/** The due in words and colour: we owe, paid in advance, or nothing. */
export async function Due({ amount, className = "" }: { amount: number; className?: string }) {
  const [t, locale] = await Promise.all([getTranslations("suppliers"), getLocale()]);
  if (!amount) return <span className={`text-muted ${className}`}>{t("settled")}</span>;
  return (
    <span className={`tabular-nums ${className}`}>
      <strong className={amount > 0 ? "text-warning" : "text-success"}>{formatMoney(fromPoisha(Math.abs(amount)), locale)}</strong>
      {amount < 0 && <span className="ml-1.5 text-muted">{t("advance")}</span>}
    </span>
  );
}
