import "dotenv/config";
import { db } from "@/lib/db";
import { seedBase } from "./seed-base";

await seedBase(db);
console.log("Roles and shop settings are ready.");
await db.$disconnect();
