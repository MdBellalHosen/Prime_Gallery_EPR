import { hashPassword } from "better-auth/crypto";
import { db } from "@/lib/db";
import { seedBase } from "../../prisma/seed-base";
import { reset } from "../integration/helpers";
import { OWNER } from "./people";

await reset();
await db.shopSettings.deleteMany();
await seedBase(db);
const role = await db.role.findFirstOrThrow({ where: { isAdmin: true } });
const user = await db.user.create({ data: { name: OWNER.name, email: OWNER.email, phone: OWNER.phone, roleId: role.id } });
await db.account.create({
  data: { userId: user.id, accountId: user.id, providerId: "credential", password: await hashPassword(OWNER.password) },
});
await db.$disconnect();
