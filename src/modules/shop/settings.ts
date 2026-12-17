import { cache } from "react";
import { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { PAYMENT_METHODS } from "@/modules/purchasing/methods";

export const DEFAULT_SHOP = { nameEn: "Prime Gellery", nameBn: "প্রাইম গ্যালারি" };

export const getShop = cache(async () => {
  const row = await db.shopSettings.findUnique({ where: { id: 1 } });
  return (
    row ?? {
      ...DEFAULT_SHOP,
      address: null,
      phone: null,
      receiptFooter: null,
      receiptLocale: "en",
      labelWidth: 50,
      labelHeight: 25,
      vatMode: "off",
      vatRate: new Prisma.Decimal(0),
      vatNumber: null,
      holdMinutes: 30,
      pairCheck: true,
      paymentMethods: [...PAYMENT_METHODS] as string[],
      referenceMethods: PAYMENT_METHODS.filter((m) => m !== "cash") as string[],
      receiptPaper: "80",
      autoPrint: true,
    }
  );
});
