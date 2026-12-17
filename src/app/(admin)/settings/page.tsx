import { getTranslations } from "next-intl/server";
import { NoAccess, Page } from "@/components/layout/page";
import { Card } from "@/components/ui/card";
import { can } from "@/modules/access/permissions";
import { requireActor } from "@/modules/access/session";
import { getShop } from "@/modules/shop/settings";
import { ShopForm } from "./shop-form";

export default async function SettingsPage() {
  const actor = await requireActor();
  if (!can(actor, "settings.manage")) return <NoAccess />;
  const [t, shop] = await Promise.all([getTranslations("settings"), getShop()]);
  return (
    <Page title={t("title")}>
      <div className="max-w-3xl">
        <Card title={t("shop")} intro={t("shopIntro")}>
          <ShopForm
            shop={{
              nameEn: shop.nameEn,
              nameBn: shop.nameBn ?? "",
              address: shop.address ?? "",
              phone: shop.phone ?? "",
              receiptFooter: shop.receiptFooter ?? "",
              receiptLocale: shop.receiptLocale,
              labelWidth: String(shop.labelWidth),
              labelHeight: String(shop.labelHeight),
            }}
          />
        </Card>
      </div>
    </Page>
  );
}
