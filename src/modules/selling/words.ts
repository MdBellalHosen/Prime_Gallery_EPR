import "server-only";
import bn from "@/messages/bn.json";
import en from "@/messages/en.json";
import type { getShop } from "@/modules/shop/settings";
import type { Paper } from "@/modules/shop/papers";

/** Everything a receipt needs apart from the sale. The receipt language does not follow the screen (PRD UI-07). */
export function receiptShop(shop: Awaited<ReturnType<typeof getShop>>) {
  return {
    nameEn: shop.nameEn,
    nameBn: shop.nameBn,
    address: shop.address,
    phone: shop.phone,
    footer: shop.receiptFooter,
    vatNumber: shop.vatMode === "off" ? null : shop.vatNumber,
    paper: shop.receiptPaper as Paper,
    language: shop.receiptLocale as "en" | "bn" | "both",
    words: { en: { ...en.receipt, method: en.method }, bn: { ...bn.receipt, method: bn.method } },
  };
}
export type ReceiptShop = ReturnType<typeof receiptShop>;
