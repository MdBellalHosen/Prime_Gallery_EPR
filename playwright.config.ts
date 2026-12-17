import "dotenv/config";
import { defineConfig } from "@playwright/test";

const PORT = 3100;
const baseURL = `http://localhost:${PORT}`;

export default defineConfig({
  testDir: "tests/e2e",
  testMatch: "*.spec.ts",
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL,
    locale: "en-GB",
    trace: "retain-on-failure",
    launchOptions: { executablePath: process.env.CHROME_PATH || undefined },
  },
  webServer: {
    // Runs on the test database. Build first with `pnpm build`.
    command: `tsx tests/e2e/prepare.ts && next start -p ${PORT}`,
    url: `${baseURL}/login`,
    env: {
      UPLOAD_DIR: "test-results/uploads",
      DATABASE_URL: process.env.TEST_DATABASE_URL ?? "",
      BETTER_AUTH_URL: baseURL,
      BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET ?? "",
    },
  },
});
