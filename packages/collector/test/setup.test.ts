// Runs the built program the way people do, against a small server on this machine.
import { execFile, execFileSync } from "node:child_process";
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from "vitest";
import packageJson from "../package.json" with { type: "json" };

let built: string;
let directory: string;
let server: Server;
let address: string;
let requests: string[];
/** Answers that a test puts in place of the normal ones. */
let answers: Record<string, [status: number, body: unknown]>;

beforeAll(() => {
  built = mkdtempSync(join(tmpdir(), "gumball-build-"));
  writeFileSync(join(built, "package.json"), '{ "type": "module" }');
  execFileSync("pnpm", ["exec", "esbuild", "src/cli.ts", "--bundle", "--platform=node", "--target=node22", "--format=esm", `--outfile=${built}/cli.js`, "--log-level=warning"], {
    cwd: join(import.meta.dirname, ".."),
  });
});
afterAll(() => rmSync(built, { recursive: true }));

beforeEach(async () => {
  directory = mkdtempSync(join(tmpdir(), "gumball-setup-"));
  requests = [];
  answers = {};
  server = createServer((request, response) => {
    const route = `${request.method} ${request.url}`;
    requests.push(route);
    const normal: Record<string, unknown> = {
      "POST /api/auth/device/code": { device_code: "device", user_code: "ABCD", verification_uri_complete: "/device?user_code=ABCD", interval: 0 },
      "POST /api/v1/device/token": { deviceId: "one", deviceToken: "tcd_one", accountEmail: "sam@example.com" },
      "GET /api/v1/collector/status": { deviceId: "one", deviceName: "laptop", accountEmail: "sam@example.com", lastSyncAt: null },
      "POST /api/v1/usage": { accepted: 1, rejected: [] },
    };
    const [status, body] = answers[route] ?? [200, normal[route]];
    request.resume().on("end", () => response.writeHead(status).end(JSON.stringify(body)));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  address = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  // Stand-ins, so that no test ever reaches the real scheduler.
  mkdirSync(join(directory, "bin"));
  for (const name of ["launchctl", "systemctl"]) {
    writeFileSync(join(directory, "bin", name), `#!/bin/sh\necho "$@" >> "${directory}/scheduler.log"\n`);
    chmodSync(join(directory, "bin", name), 0o755);
  }
});
afterEach(async () => {
  await new Promise((resolve) => server.close(resolve));
  rmSync(directory, { recursive: true });
});

const config = (name: string) => join(directory, "config", name);
const settings = () => JSON.parse(readFileSync(join(directory, "claude/settings.json"), "utf8"));

/** Places the program where npx would, unless told otherwise. */
function place(folder = "cache/_npx/123/node_modules/gumball-sh/dist", version = packageJson.version): string {
  const script = join(directory, folder, "cli.js");
  mkdirSync(dirname(script), { recursive: true });
  cpSync(join(built, "package.json"), join(dirname(script), "package.json"));
  writeFileSync(script, readFileSync(join(built, "cli.js"), "utf8").replace(`version: "${packageJson.version}"`, `version: "${version}"`));
  return script;
}

function run(script: string, ...options: string[]): Promise<{ code: number; output: string }> {
  const environment = {
    PATH: [join(directory, "bin"), dirname(process.execPath), "/usr/bin", "/bin"].join(delimiter),
    HOME: directory,
    XDG_CONFIG_HOME: join(directory, "xdg"),
    GUMBALL_CONFIG_DIR: join(directory, "config"),
    CLAUDE_CONFIG_DIR: join(directory, "claude"),
  };
  return new Promise((resolve) =>
    execFile(process.execPath, [script, ...options], { env: environment }, (error, stdout, stderr) =>
      resolve({ code: error ? Number(error.code) : 0, output: stdout + stderr }),
    ),
  );
}
const setup = (script: string) => run(script, "setup", "--server", address, "--no-browser");

function writeTranscript(): void {
  const project = join(directory, "claude/projects/project");
  mkdirSync(project, { recursive: true });
  const record = {
    type: "assistant", timestamp: new Date().toISOString(), sessionId: "a", requestId: "r", entrypoint: "cli",
    message: { id: "m", model: "claude-opus-5-5", usage: { input_tokens: 1, output_tokens: 2 } },
  };
  writeFileSync(join(project, "a.jsonl"), JSON.stringify(record) + "\n");
}

test("setup links, uploads and leaves a hook that outlives the npx cache", async () => {
  writeTranscript();
  const script = place();
  const { code, output } = await setup(script);
  expect(output).toContain("Uploaded 1 hourly totals");
  expect(output).toContain("Setup is finished");
  expect(output).toContain("npx gumball-sh status");
  expect(code).toBe(0);

  const { args } = settings().hooks.Stop[0].hooks[0];
  expect(args[0]).toBe(config("gumball.mjs"));
  rmSync(join(directory, "cache"), { recursive: true });
  const status = await run(args[0], "status");
  expect(status.code).toBe(0);
  // The copy still knows how the person started the original.
  expect((await run(args[0], "--help")).output).toContain("Usage: npx gumball-sh <command>");
});

test("setup can run again without a new login, and remembers the server", async () => {
  const script = place();
  // Nobody has used Claude Code here yet, which is not a problem.
  expect((await setup(script)).output).toContain("no Claude Code usage");
  const again = await run(script, "setup");
  expect(again).toMatchObject({ code: 0, output: expect.stringContaining("Already linked to sam@example.com") });
  expect(requests.filter((route) => route.includes("device/code"))).toHaveLength(1);
  expect(settings().hooks.Stop).toHaveLength(1);

  const other = await run(script, "setup", "--server", "https://other.example");
  expect(other).toMatchObject({ code: 1, output: expect.stringContaining("npx gumball-sh logout") });
});

test("setup asks for a new approval after the machine was unlinked on the website", async () => {
  const script = place();
  await setup(script);
  answers["GET /api/v1/collector/status"] = [401, { error: "unauthorized" }];
  expect((await setup(script)).output).toContain("Linked to sam@example.com");
  expect(requests.filter((route) => route.includes("device/code"))).toHaveLength(2);
});

test("a failed upload still turns on automatic sync, and setup says what is left", async () => {
  writeTranscript();
  answers["POST /api/v1/usage"] = [500, { error: "internal_error" }];
  const script = place();
  const { code, output } = await setup(script);
  expect(code).toBe(1);
  expect(output).toContain("setup is not finished");
  expect(output).toContain("500 (internal_error)");
  expect(settings().hooks.Stop).toHaveLength(1);
});

test.runIf(["darwin", "linux"].includes(process.platform))("setup uses the hourly schedule where hooks are blocked", async () => {
  mkdirSync(join(directory, "claude"));
  writeFileSync(join(directory, "claude/settings.json"), JSON.stringify({ disableAllHooks: true }));
  const { code, output } = await setup(place());
  expect(output).toContain("Hourly sync is on");
  expect(code).toBe(0);
  expect(settings()).toEqual({ disableAllHooks: true });
  const job = process.platform === "darwin" ? "Library/LaunchAgents/gumball.sync.plist" : "xdg/systemd/user/gumball.service";
  expect(readFileSync(join(directory, job), "utf8")).toContain(config("gumball.mjs"));
  expect(readFileSync(join(directory, "scheduler.log"), "utf8")).toMatch(/bootstrap|enable/);
});

test("only a newer version replaces the copy, unless setup runs again", async () => {
  await setup(place());
  const installed = () => JSON.parse(readFileSync(config("program.json"), "utf8")).version;
  await run(place("old/_npx/1", "0.0.1"), "status");
  expect(installed()).toBe(packageJson.version);
  await run(place("new/_npx/1", "99.0.0"), "status");
  expect(installed()).toBe("99.0.0");
  expect(readFileSync(config("gumball.mjs"), "utf8")).toContain('version: "99.0.0"');
  await setup(place());
  expect(installed()).toBe(packageJson.version);
});

test("an outdated collector explains how to update, also in status", async () => {
  await setup(place());
  writeTranscript();
  answers["POST /api/v1/usage"] = [426, { error: "collector_outdated" }];
  const advice = "too old for the server. Update it with: npx gumball-sh@latest setup";
  const copy = config("gumball.mjs");
  expect((await run(copy, "sync")).output).toContain(advice);
  await run(copy, "sync", "--automatic");
  expect((await run(copy, "status")).output).toContain(advice);
  // Once it works again, status no longer mentions the old problem.
  delete answers["POST /api/v1/usage"];
  await setup(place());
  expect((await run(copy, "status")).output).not.toContain(advice);
});

test("after logging out or turning the hook off, a hook that still runs stays silent", async () => {
  const script = place();
  await setup(script);
  const [handler] = settings().hooks.Stop[0].hooks;
  await run(script, "uninstall-hook");
  await run(script, "logout");
  expect(existsSync(handler.args[0])).toBe(true);
  requests = [];
  expect(await run(handler.args[0], ...handler.args.slice(1))).toEqual({ code: 0, output: "" });
  expect(requests).toEqual([]);
});
