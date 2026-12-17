"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { normalizePhone } from "@/lib/format";
import { parsePairs } from "@/lib/money";
import { actorWith, requestInfo } from "@/modules/access/session";
import { changed, writeAudit } from "@/modules/system/audit";
import { fail, type ErrorKey, type Result } from "@/modules/system/result";
import { DEFAULT_SHOP } from "./settings";

const input = z.object({
  nameEn: z.string().trim().min(1).max(80),
  nameBn: z.string().trim().max(80),
  address: z.string().trim().max(300),
  phone: z.string().trim().max(40),
  receiptFooter: z.string().trim().max(300),
  receiptLocale: z.enum(["en", "bn", "both"]),
  labelWidth: z.string().max(10),
  labelHeight: z.string().max(10),
});

export type ShopInput = z.input<typeof input>;

export async function saveShop(raw: ShopInput): Promise<Result> {
  const actor = await actorWith("settings.manage");
  if (!actor) return fail("notAllowed");
  const parsed = input.safeParse(raw);
  if (!parsed.success) return fail("checkForm", { nameEn: "required" });
  const v = parsed.data;
  const phone = v.phone ? normalizePhone(v.phone) : null;
  if (v.phone && !phone) return fail("checkForm", { phone: "phoneInvalid" });
  const fields: Record<string, ErrorKey> = {};
  const size = (name: "labelWidth" | "labelHeight", min: number) => {
    const mm = parsePairs(v[name]) ?? 0;
    if (mm < min || mm > 120) fields[name] = "labelSize";
    return mm;
  };
  const labelWidth = size("labelWidth", 20);
  const labelHeight = size("labelHeight", 20);
  if (Object.keys(fields).length) return fail("checkForm", fields);
  const data = {
    nameEn: v.nameEn,
    nameBn: v.nameBn || null,
    address: v.address || null,
    phone,
    receiptFooter: v.receiptFooter || null,
    receiptLocale: v.receiptLocale,
    labelWidth,
    labelHeight,
  };
  const request = await requestInfo();
  await db.$transaction(async (tx) => {
    const old = await tx.shopSettings.upsert({ where: { id: 1 }, update: {}, create: { id: 1, ...DEFAULT_SHOP } });
    await tx.shopSettings.update({ where: { id: 1 }, data });
    const { nameEn, nameBn, address, phone: oldPhone, receiptFooter, receiptLocale, labelWidth, labelHeight } = old;
    const diff = changed({ nameEn, nameBn, address, phone: oldPhone, receiptFooter, receiptLocale, labelWidth, labelHeight }, data);
    if (diff) await writeAudit(tx, actor, request, { action: "update", entity: "settings", label: v.nameEn, ...diff });
  });
  refresh();
  return { ok: true };
}
