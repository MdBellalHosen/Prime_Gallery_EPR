import "dotenv/config";
import { db } from "@/lib/db";
import { seedBase } from "./seed-base";

await seedBase(db);
console.log("Roles, shop settings and shoe lists are ready.");
await db.$disconnect();
