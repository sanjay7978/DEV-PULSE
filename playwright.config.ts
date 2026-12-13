import { defineConfig, devices } from "@playwright/test";
import { E2E_DATABASE_URL, E2E_PORT } from "./e2e/config";

/**
 * End-to-end tests run the production build (`npm run build` first) against
 * a throwaway local Postgres seeded by e2e/global-setup.ts. No Google, GitHub,
 * or LLM calls are made: the session is seeded directly, reports come from the
 * analysis cache, and every external key is blanked so a cache miss fails fast.
 */
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : [["list"]],
  globalSetup: "./e2e/global-setup.ts",
  use: {
    baseURL: `http://localhost:${E2E_PORT}`,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"], channel: process.env.E2E_CHROMIUM_CHANNEL } },
    ...(process.env.E2E_WEBKIT === "1" ? [{ name: "webkit", use: { ...devices["Desktop Safari"] } }] : []),
  ],
  webServer: {
    command: `npm run start -- -p ${E2E_PORT}`,
    url: `http://localhost:${E2E_PORT}`,
    reuseExistingServer: false,
    timeout: 60_000,
    // Real env vars win over .env/.env.local, so these keep the server offline and on the test DB.
    env: {
      DATABASE_URL: E2E_DATABASE_URL,
      DIRECT_URL: E2E_DATABASE_URL,
      GITHUB_TOKEN: "",
      GEMINI_API_KEY: "",
      OPENROUTER_API_KEY: "",
      GOOGLE_CLIENT_ID: "e2e-client-id",
      GOOGLE_CLIENT_SECRET: "e2e-client-secret",
      GOOGLE_REDIRECT_URI: `http://localhost:${E2E_PORT}/api/auth/callback`,
    },
  },
});
