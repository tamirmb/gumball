import { execFile, spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "@playwright/test";

const collector = join(import.meta.dirname, "../../../packages/collector/dist/cli.js");
const directory = process.env.E2E_DIRECTORY!;
const environment = {
  ...process.env,
  // Keeps an hourly sync that the person running this has installed out of the results.
  HOME: directory,
  GUMBALL_CONFIG_DIR: join(directory, "config"),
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

/** Runs the installed hook the way Claude Code does: no shell, with the event on standard input. */
async function runInstalledHook(event: "Stop" | "SessionEnd") {
  const settings = JSON.parse(readFileSync(join(directory, "claude/settings.json"), "utf8"));
  const [{ command, args }] = settings.hooks[event].at(-1).hooks;
  const hook = promisify(execFile)(command, args, { env: environment, timeout: 5000 });
  hook.child.stdin!.end(JSON.stringify({ hook_event_name: event }));
  expect(await hook).toEqual({ stdout: "", stderr: "" });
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
  await page.getByRole("link", { name: "Riley" }).click();
  await expect(page.getByLabel("Login code")).toHaveValue(code);
  await page.getByRole("button", { name: "Approve" }).click();
  await expect(page.getByRole("heading", { name: "Device linked" })).toBeVisible();
  expect(await finished).toBe(0);
  expect(output).toContain("Linked to riley@example.com");

  expect(await run("sync")).toContain("Uploaded 1 hourly totals");
  expect(await run("sync")).toContain("Already up to date");
  await page.getByRole("link", { name: "Go to my usage" }).click();
  const totals = page.locator(".tiles");
  await expect(totals).toContainText("1,234Responses1Active days1");
  await page.getByRole("button", { name: "1 day" }).click();
  await expect(page.getByText("Last 24 hours")).toBeVisible();
  await expect(totals).toContainText("1,234Responses1Active days1");
  await page.getByText("Show by day").click();
  await expect(page.getByRole("cell", { name: "Opus 5.5" })).toBeVisible();
  await expect(page.getByRole("img", { name: "Opus 5.5 100.0%" })).toBeVisible();
  await expect(page.getByRole("figure").getByRole("listitem")).toContainText("Opus 5.5Anthropic1.2K100.0%");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export image" }).click();
  expect((await download).suggestedFilename()).toBe("gumball-1-day.png");
  const image = readFileSync(await (await download).path());
  // A PNG states its width and height right after its signature.
  expect([image.toString("latin1", 1, 4), image.readUInt32BE(16), image.readUInt32BE(20)]).toEqual(["PNG", 2400, 1490]);

  writeTranscript(234, 766);
  await run("sync");
  await page.reload();
  await expect(totals).toContainText("3,000Responses2");

  expect(await run("install-hook")).toContain("Automatic sync is on");
  expect(await run("status")).toContain("has not finished a sync yet");
  writeTranscript(234, 766, 1000);
  await runInstalledHook("Stop");
  await expect.poll(() => run("status")).toContain("on (hook), last ran at");
  await page.reload();
  await expect(totals).toContainText("5,000Responses3");
  // Too soon after the last one, so only the end of the session syncs again.
  writeTranscript(234, 766, 1000, 2000);
  await runInstalledHook("Stop");
  expect(await run("status")).toContain("1 hourly totals");
  await runInstalledHook("SessionEnd");
  await expect.poll(() => run("status")).toContain("0 hourly totals");
  expect(await run("uninstall-hook")).toContain("The hook is off");
  expect(await run("status")).toContain("Automatic:  off");

  await page.getByRole("button", { name: "Unlink" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Unlink" }).click();
  await expect(page.getByText("Unlinked")).toBeVisible();
  await page.getByRole("button", { name: "Delete" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
  await expect(page.getByRole("heading", { name: "Link this computer" })).toBeVisible();
  await expect(page.getByTestId("setup-command")).toHaveText("$ npx gumballs setup");
  await page.getByRole("button", { name: "Agent", exact: true }).click();
  await expect(page.getByTestId("agent-prompt")).toContainText("https://gumball.sh/SETUP.md");
  await expect(run("status")).rejects.toThrow("no longer recognizes this device");
  expect(await run("logout")).toContain("no longer linked");
  // A local test server must not affect a later login to a real one.
  expect(existsSync(join(directory, "config/previous-login.json"))).toBe(false);
});

test("someone downloads their data and deletes their account", async ({ page }) => {
  await page.goto("/account");
  // A test user of its own, because the account is gone afterwards.
  await page.goto("/dev/sign-in?as=morgan&next=/account");
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download my data" }).click();
  expect(readFileSync(await (await download).path(), "utf8")).toContain("morgan@example.com");
  await expect(page.getByRole("button", { name: "Delete my account" })).toBeDisabled();
  await page.getByLabel("Type morgan@example.com to confirm").fill("morgan@example.com");
  await page.getByRole("button", { name: "Delete my account" }).click();
  await expect(page.getByRole("heading", { name: "Know where your tokens go." })).toBeVisible();
});

test("a made-up code is refused", async ({ page }) => {
  await page.goto("/device?user_code=ABCD2345");
  await page.getByRole("link", { name: "Riley" }).click();
  await page.getByRole("button", { name: "Approve" }).click();
  await expect(page.getByRole("alert")).toContainText("not valid");
});
