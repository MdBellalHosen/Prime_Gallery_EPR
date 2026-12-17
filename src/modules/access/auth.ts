import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { db } from "@/lib/db";

export const PASSWORD_MIN = 10;
export const PASSWORD_MAX = 128;

/**
 * There is no /api/auth route on purpose. Login, logout and password change go
 * through our own server actions, which check permissions, limit tries and write
 * the audit log.
 */
export const auth = betterAuth({
  appName: "Prime Gellery ERP",
  database: prismaAdapter(db, { provider: "postgresql" }),
  emailAndPassword: {
    enabled: true,
    disableSignUp: true,
    minPasswordLength: PASSWORD_MIN,
    maxPasswordLength: PASSWORD_MAX,
  },
  session: { expiresIn: 60 * 60 * 12 },
  telemetry: { enabled: false },
  plugins: [nextCookies()],
});
