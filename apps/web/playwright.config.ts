import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig } from "@playwright/test";

// Workers reload this file, so the directory is passed on through the environment.
process.env.E2E_DIRECTORY ??= mkdtempSync(join(tmpdir(), "tokencount-e2e-"));
const environment = {
  API_PORT: "3100",
  WEB_PORT: "5273",
  DATABASE_PATH: join(process.env.E2E_DIRECTORY, "e2e.db"),
};

export default defineConfig({
  testDir: "e2e",
  timeout: 45_000,
  use: { baseURL: "http://localhost:5273", channel: "chrome", screenshot: "only-on-failure" },
  webServer: [
    { command: "pnpm --filter @tokencount/server dev", url: "http://127.0.0.1:3100/healthz", env: environment },
    { command: "pnpm dev", url: "http://localhost:5273", env: environment },
  ],
});
