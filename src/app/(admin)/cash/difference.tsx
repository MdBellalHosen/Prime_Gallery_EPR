import { getLocale, getTranslations } from "next-intl/server";
import { formatMoney } from "@/lib/money";
import { fromPoisha } from "@/lib/poisha";

/** Counted minus expected, in words and not only in colour. */
export async function Difference({ amount, className = "" }: { amount: number; className?: string }) {
  const [t, locale] = await Promise.all([getTranslations("cash"), getLocale()]);
  if (!amount) return <span className={`text-success ${className}`}>{t("exact")}</span>;
  return (
    <span className={`font-semibold ${amount < 0 ? "text-danger" : "text-warning"} ${className}`}>
      {t(amount < 0 ? "short" : "over", { amount: formatMoney(fromPoisha(Math.abs(amount)), locale) })}
    </span>
  );
}
