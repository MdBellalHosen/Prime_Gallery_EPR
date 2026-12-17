import { getTranslations } from "next-intl/server";
import { Tabs } from "@/components/layout/tabs";

export async function StockTabs({ current }: { current: "/stock" | "/stock/movements" | "/stock/racks" }) {
  const t = await getTranslations("stock");
  return (
    <Tabs
      label={t("title")}
      current={current}
      items={[
        { href: "/stock", name: t("tabStock") },
        { href: "/stock/movements", name: t("tabMoves") },
        { href: "/stock/racks", name: t("tabRacks") },
      ]}
    />
  );
}
