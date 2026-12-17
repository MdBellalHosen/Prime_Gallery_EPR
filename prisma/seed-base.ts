import type { PrismaClient } from "@/generated/prisma/client";
import { DEFAULT_ROLES } from "@/modules/access/permissions";
import { seedCatalogue } from "@/modules/catalog/seed";
import { DEFAULT_SHOP } from "@/modules/shop/settings";

/** Safe to run again: it only adds what is missing and never overwrites the shop's own changes. */
export async function seedBase(db: PrismaClient) {
  await db.shopSettings.upsert({ where: { id: 1 }, update: {}, create: { id: 1, ...DEFAULT_SHOP } });
  for (const { permissions, ...role } of DEFAULT_ROLES) {
    const found = await db.role.findUnique({ where: { nameEn: role.nameEn } });
    if (!found)
      await db.role.create({
        data: { ...role, permissions: { create: permissions.map((permission) => ({ permission })) } },
      });
  }
  await seedCatalogue(db);
}
