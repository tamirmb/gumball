import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig } from "@playwright/test";

// Workers reload this file, so the directory is passed on through the environment.
process.env.E2E_DIRECTORY ??= mkdtempSync(join(tmpdir(), "tokencount-e2e-"));
const environment = {
  API_PORT: "3100",
  WEB_PORT: "3100",
  // Keeps the links to test users, which production builds leave out.
  NODE_ENV: "development",
  SITE_DIRECTORY: join(process.env.E2E_DIRECTORY, "site"),
  DATABASE_PATH: join(process.env.E2E_DIRECTORY, "e2e.db"),
};

export default defineConfig({
  testDir: "e2e",
  timeout: 45_000,
  use: { baseURL: "http://localhost:3100", channel: "chrome", screenshot: "only-on-failure" },
  webServer: {
    command: `pnpm exec vite build --outDir "${environment.SITE_DIRECTORY}" && pnpm --filter @tokencount/server dev`,
    url: "http://127.0.0.1:3100/healthz",
    env: environment,
  },
});
