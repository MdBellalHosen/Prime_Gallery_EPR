import { db } from "@/lib/db";
import { ALL_PERMISSIONS, type Permission } from "@/modules/access/permissions";
import type { TrashActor } from "@/modules/system/trash";

export const hasDatabase = Boolean(process.env.DATABASE_URL);

/** Empties the test database. Refuses any database whose name does not end in "test". */
export async function reset() {
  const [{ name }] = await db.$queryRaw<{ name: string }[]>`SELECT current_database() AS name`;
  if (!name.endsWith("test")) throw new Error(`Refusing to empty "${name}"`);
  await db.loginAttempt.deleteMany();
  await db.heldBill.deleteMany();
  await db.sale.deleteMany();
  await db.cashMovement.deleteMany();
  await db.shift.deleteMany();
  await db.register.deleteMany();
  await db.customer.deleteMany();
  await db.purchase.deleteMany();
  await db.supplierPayment.deleteMany();
  await db.supplier.deleteMany();
  await db.sizeRun.deleteMany();
  await db.article.deleteMany();
  await db.location.deleteMany();
  await db.category.deleteMany();
  await db.brand.deleteMany();
  await db.colour.deleteMany();
  await db.sizeChart.deleteMany();
  await db.attribute.deleteMany();
  await db.user.deleteMany();
  await db.role.deleteMany();
  await db.deleteBatch.deleteMany();
  await db.$executeRaw`ALTER SEQUENCE purchase_number_seq RESTART`;
  await db.$executeRaw`ALTER SEQUENCE supplier_return_number_seq RESTART`;
}

export async function makeRole(nameEn: string, permissions: Permission[] | "admin") {
  return db.role.create({
    data: {
      nameEn,
      isAdmin: permissions === "admin",
      permissions: { create: permissions === "admin" ? [] : permissions.map((permission) => ({ permission })) },
    },
  });
}

export async function makeUser(name: string, roleId: string) {
  return db.user.create({ data: { name, email: `${name.toLowerCase().replace(/\s/g, ".")}@example.com`, roleId } });
}

export function actor(user: { id: string; name: string }, permissions: Permission[] | "admin"): TrashActor {
  return {
    id: user.id,
    name: user.name,
    isAdmin: permissions === "admin",
    permissions: new Set(permissions === "admin" ? ALL_PERMISSIONS : permissions),
  };
}
