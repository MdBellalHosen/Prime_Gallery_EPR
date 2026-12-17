import { getTranslations } from "next-intl/server";
import { NoAccess, Page } from "@/components/layout/page";
import { Card } from "@/components/ui/card";
import { can } from "@/modules/access/permissions";
import { requireActor } from "@/modules/access/session";
import { getShop } from "@/modules/shop/settings";
import type { SellSettings } from "@/modules/shop/settings.actions";
import { SellingForm } from "./selling-form";
import { ShopForm } from "./shop-form";

export default async function SettingsPage() {
  const actor = await requireActor();
  if (!can(actor, "settings.manage")) return <NoAccess />;
  const [t, shop] = await Promise.all([getTranslations("settings"), getShop()]);
  return (
    <Page title={t("title")}>
      <div className="flex max-w-3xl flex-col gap-4.5">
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
        <Card title={t("selling")} intro={t("sellingIntro")}>
          <SellingForm
            settings={{
              vatMode: shop.vatMode as SellSettings["vatMode"],
              vatRate: String(Number(shop.vatRate)),
              vatNumber: shop.vatNumber ?? "",
              holdMinutes: String(shop.holdMinutes),
              pairCheck: shop.pairCheck,
              autoPrint: shop.autoPrint,
              receiptPaper: shop.receiptPaper as SellSettings["receiptPaper"],
              paymentMethods: shop.paymentMethods as SellSettings["paymentMethods"],
              referenceMethods: shop.referenceMethods as SellSettings["referenceMethods"],
            }}
          />
        </Card>
      </div>
    </Page>
  );
}
