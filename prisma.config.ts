import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations", seed: "tsx prisma/seed.ts" },
  // A dummy value lets `prisma generate` run before .env exists.
  datasource: { url: process.env.DATABASE_URL ?? "postgresql://not-set" },
});
