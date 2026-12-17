import { cache } from "react";
import { db } from "@/lib/db";

export const DEFAULT_SHOP = { nameEn: "Prime Gellery", nameBn: "প্রাইম গ্যালারি" };

export const getShop = cache(async () => {
  const row = await db.shopSettings.findUnique({ where: { id: 1 } });
  return (
    row ?? { ...DEFAULT_SHOP, address: null, phone: null, receiptFooter: null, receiptLocale: "en", labelWidth: 50, labelHeight: 25 }
  );
});
