import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

const globalForDb = globalThis as unknown as { db?: PrismaClient };

function createClient() {
  return new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
  });
}

export const db = globalForDb.db ?? createClient();

// Next.js reloads modules in development. Keep one connection pool.
if (process.env.NODE_ENV !== "production") globalForDb.db = db;

export type Tx = Parameters<Parameters<typeof db.$transaction>[0]>[0];
