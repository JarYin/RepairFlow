import { defineConfig, devices } from "@playwright/test";

// Dedicated ports, so the tests never hit a dev server left running on 3000/4000.
const API_PORT = 4100;
const WEB_PORT = 3100;

export default defineConfig({
  testDir: "./e2e",
  forbidOnly: !!process.env.CI,
  reporter: "list",
  use: { baseURL: `http://localhost:${WEB_PORT}` },
  projects: [{ name: "chromium", use: devices["Desktop Chrome"] }],
  webServer: [
    {
      command:
        "pnpm --filter api... build && pnpm --filter api start:prod",
      env: {
        PORT: String(API_PORT),
        // Throwaway values for the Postgres in compose.yaml (pnpm db:up, db:migrate).
        DATABASE_URL: "postgres://app_tenant@127.0.0.1:5432/repairflow",
        JWT_SECRET: "playwright-only-secret-that-signs-nothing-real",
        WEB_ORIGIN: `http://localhost:${WEB_PORT}`,
        // Every run signs up new Shops from one address.
        SIGNUP_LIMIT_PER_IP: "100000",
        SIGNUP_LIMIT_PER_DAY: "100000",
      },
      url: `http://localhost:${API_PORT}/api/health`,
      timeout: 120_000,
    },
    {
      // The rewrite target is fixed at build time, as it is in production.
      command: "pnpm --filter web... build && pnpm --filter web start",
      env: {
        API_ORIGIN: `http://localhost:${API_PORT}`,
        PORT: String(WEB_PORT),
      },
      url: `http://localhost:${WEB_PORT}`,
      timeout: 240_000,
    },
  ],
});
