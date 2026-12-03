import { execSync } from "node:child_process";
import { defineConfig, devices } from "@playwright/test";

/**
 * Full-stack E2E: a production build of the app against a REAL local Supabase
 * (Auth + PostgREST + Storage + Realtime + Mailpit) started with `npx supabase start`.
 *
 *   npx supabase start            # once (Docker)
 *   npm run test:stack
 *
 * Keys come from `supabase status` (local demo keys, never production ones).
 * Tests create their own users with unique emails; they never reset the database.
 */
function localSupabase(): Record<string, string> {
  if (process.env.STACK_ANON_KEY && process.env.STACK_SERVICE_ROLE_KEY) {
    return {
      API_URL: process.env.STACK_API_URL ?? "http://127.0.0.1:54321",
      ANON_KEY: process.env.STACK_ANON_KEY,
      SERVICE_ROLE_KEY: process.env.STACK_SERVICE_ROLE_KEY,
      MAILPIT_URL: process.env.STACK_MAILPIT_URL ?? "http://127.0.0.1:54324",
    };
  }
  const out = execSync("npx supabase status -o json", { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  return JSON.parse(out);
}

const sb = localSupabase();
if (!/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(sb.API_URL ?? "")) {
  throw new Error("test:stack only runs against a LOCAL Supabase instance");
}

export const STACK_CRON_SECRET = "stack-e2e-cron-secret-not-a-real-one";
const PORT = 3000; // matches auth.site_url / additional_redirect_urls in supabase/config.toml
const baseURL = `http://localhost:${PORT}`;

process.env.STACK_API_URL = sb.API_URL;
process.env.STACK_ANON_KEY = sb.ANON_KEY;
process.env.STACK_SERVICE_ROLE_KEY = sb.SERVICE_ROLE_KEY;
process.env.STACK_MAILPIT_URL = sb.MAILPIT_URL;

export default defineConfig({
  testDir: "tests/stack",
  globalSetup: "./tests/stack/global-setup.ts",
  fullyParallel: false,
  workers: 1,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  retries: 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL,
    trace: "off",
    locale: "ar-IQ",
    timezoneId: "Asia/Baghdad",
    launchOptions: process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {},
    ...devices["Desktop Chrome"],
  },
  webServer: {
    command: `npm run build && npx next start -p ${PORT}`,
    url: baseURL,
    timeout: 400_000,
    reuseExistingServer: false,
    env: {
      NEXT_PUBLIC_APP_URL: baseURL,
      NEXT_PUBLIC_SUPABASE_URL: sb.API_URL!,
      NEXT_PUBLIC_SUPABASE_ANON_KEY: sb.ANON_KEY!,
      SUPABASE_SERVICE_ROLE_KEY: sb.SERVICE_ROLE_KEY!,
      AI_PROVIDER: "test",
      // production builds refuse the AI test adapter unless this flag is set AND Supabase is loopback
      BAHITH_E2E_STACK: "1",
      CRON_SECRET: STACK_CRON_SECRET,
    },
  },
});
