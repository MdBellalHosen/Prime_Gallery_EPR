import { getLocale, getTranslations } from "next-intl/server";
import { formatNumber } from "@/lib/format";

export async function PurchaseStatus({ purchase: { pairs, receivedPairs } }: { purchase: { pairs: number; receivedPairs: number } }) {
  const [t, locale] = await Promise.all([getTranslations("purchases"), getLocale()]);
  if (receivedPairs >= pairs) return <span className="font-medium text-success">{t("received")}</span>;
  if (!receivedPairs) return <span className="font-medium text-info">{t("ordered")}</span>;
  return (
    <span className="font-medium text-warning tabular-nums">
      {t("partial", { received: formatNumber(receivedPairs, locale), pairs: formatNumber(pairs, locale) })}
    </span>
  );
}
