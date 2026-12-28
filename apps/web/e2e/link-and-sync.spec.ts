import { execFile, spawn } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "@playwright/test";

const collector = join(import.meta.dirname, "../../../packages/collector/dist/cli.js");
const directory = process.env.E2E_DIRECTORY!;
const environment = {
  ...process.env,
  TOKENCOUNT_CONFIG_DIR: join(directory, "config"),
  CLAUDE_CONFIG_DIR: join(directory, "claude"),
};
const run = async (...options: string[]) =>
  (await promisify(execFile)("node", [collector, ...options], { env: environment })).stdout;

function writeTranscript(...outputTokens: number[]) {
  const project = join(directory, "claude/projects/secret-project");
  mkdirSync(project, { recursive: true });
  const lines = outputTokens.map((output, index) =>
    JSON.stringify({
      type: "assistant",
      timestamp: new Date().toISOString(),
      sessionId: "session-a",
      requestId: `req_${index}`,
      entrypoint: "cli",
      message: {
        id: `msg_${index}`,
        model: "claude-opus-5-5",
        usage: { input_tokens: 1000, output_tokens: output, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 },
      },
    }),
  );
  writeFileSync(join(project, "session-a.jsonl"), lines.join("\n") + "\n");
}

test("link a device, sync, see usage, and unlink", async ({ page, baseURL }) => {
  writeTranscript(234);
  const login = spawn("node", [collector, "login", "--server", baseURL!, "--name", "Test laptop", "--no-browser"], {
    env: environment,
  });
  const finished = new Promise<number | null>((resolve) => login.on("close", resolve));
  let output = "";
  login.stdout.on("data", (chunk) => (output += chunk));
  login.stderr.on("data", (chunk) => (output += chunk));
  await expect.poll(() => output).toContain("shows this code");
  const url = /https?:\S+/.exec(output)![0];
  const code = /this code: (\S+)/.exec(output)![1]!;

  await page.goto(url);
  await page.getByRole("link", { name: "Sign in as a local test user" }).click();
  await expect(page.getByLabel("Login code")).toHaveValue(code);
  await page.getByRole("button", { name: "Approve" }).click();
  await expect(page.getByRole("heading", { name: "Device linked" })).toBeVisible();
  expect(await finished).toBe(0);
  expect(output).toContain("Linked to dev@example.com");

  expect(await run("sync")).toContain("Uploaded 1 hourly totals");
  expect(await run("sync")).toContain("Already up to date");
  await page.getByRole("link", { name: "Go to my usage" }).click();
  await expect(page.getByText("1,234 tokens in 1 responses")).toBeVisible();
  await expect(page.getByRole("cell", { name: "claude-opus-5-5" })).toBeVisible();

  writeTranscript(234, 766);
  await run("sync");
  await page.reload();
  await expect(page.getByText("3,000 tokens in 2 responses")).toBeVisible();

  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Unlink" }).click();
  await expect(page.getByText("No linked devices.")).toBeVisible();
  await expect(run("status")).rejects.toThrow("no longer recognizes this device");
  expect(await run("logout")).toContain("no longer linked");
  // A local test server must not affect a later login to a real one.
  expect(existsSync(join(directory, "config/previous-login.json"))).toBe(false);
});

test("a made-up code is refused", async ({ page }) => {
  await page.goto("/device?user_code=ABCD2345");
  await page.getByRole("link", { name: "Sign in as a local test user" }).click();
  await page.getByRole("button", { name: "Approve" }).click();
  await expect(page.getByRole("alert")).toContainText("not valid");
});
