import { chmodSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { installHook, isHookInstalled, isSyncDue, runHook, uninstallHook, withHooks, withoutHooks, type Settings } from "../src/hook.js";
import { loadUploaded, saveUploaded } from "../src/storage.js";

let directory: string;
let settingsPath: string;

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), "tokencount-hook-"));
  mkdirSync(join(directory, "claude"));
  settingsPath = join(directory, "claude/settings.json");
  vi.stubEnv("CLAUDE_CONFIG_DIR", join(directory, "claude"));
  vi.stubEnv("TOKENCOUNT_CONFIG_DIR", join(directory, "config"));
});
afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(directory, { recursive: true });
});

const existing: Settings = {
  model: "opus",
  hooks: {
    Stop: [{ hooks: [{ type: "command", command: "say done" }] }],
    PreToolUse: [{ matcher: "Bash", hooks: [{ type: "command", command: "check" }] } as never],
  },
};

describe("changing settings", () => {
  test("adds one hook per event next to existing ones, however often it is installed", () => {
    const once = withHooks(existing, "/bin/node", "/old/cli.js");
    const twice = withHooks(once, "/bin/node", "/new path/cli.js");
    expect(twice.hooks!.Stop).toEqual([
      existing.hooks!.Stop![0],
      { hooks: [{ type: "command", command: "/bin/node", args: ["/new path/cli.js", "run-tokencount-hook", "Stop"], timeout: 10 }] },
    ]);
    expect(twice.hooks!.SessionEnd).toHaveLength(1);
    expect(twice.hooks!.PreToolUse).toEqual(existing.hooks!.PreToolUse);
  });

  test("removing it restores the original settings", () => {
    expect(withoutHooks(withHooks(existing, "node", "cli.js"))).toEqual(existing);
    expect(withoutHooks(withHooks({}, "node", "cli.js"))).toEqual({});
    expect(withoutHooks(existing)).toEqual(existing);
  });

  test("a hook sharing a group with ours is kept", () => {
    const settings = withHooks({}, "node", "cli.js");
    settings.hooks!.Stop![0]!.hooks!.push({ type: "command", command: "mine" });
    expect(withoutHooks(settings)).toEqual({ hooks: { Stop: [{ hooks: [{ type: "command", command: "mine" }] }] } });
  });

  test("a linked settings file stays a link and keeps its formatting and permissions", async () => {
    const target = join(directory, "dotfiles.json");
    const original = JSON.stringify(existing, null, 4) + "\n";
    writeFileSync(target, original);
    chmodSync(target, 0o640);
    symlinkSync(target, settingsPath);
    await installHook("/cli.js");
    expect(lstatSync(settingsPath).isSymbolicLink()).toBe(true);
    expect(await isHookInstalled()).toBe(true);
    expect(statSync(target).mode & 0o777).toBe(0o640);
    await uninstallHook();
    expect(readFileSync(target, "utf8")).toBe(original);
    expect(readdirSync(directory).filter((name) => name.endsWith(".tmp"))).toEqual([]);
  });

  test("a missing file is created, and a broken one is left alone", async () => {
    await installHook("/cli.js");
    expect(await isHookInstalled()).toBe(true);
    writeFileSync(settingsPath, "{ broken");
    await expect(installHook("/cli.js")).rejects.toThrow("left unchanged");
    expect(readFileSync(settingsPath, "utf8")).toBe("{ broken");
  });

  test("warns when hooks are turned off", async () => {
    writeFileSync(settingsPath, JSON.stringify({ disableAllHooks: true }));
    expect((await installHook("/cli.js")).isBlocked).toBe(true);
  });
});

test("answers sync at most every five minutes, and the end of a session always does", () => {
  const minute = 60_000;
  const now = 100 * minute;
  expect(isSyncDue("Stop", undefined, now)).toBe(true);
  expect(isSyncDue("Stop", now - 4 * minute, now)).toBe(false);
  expect(isSyncDue("Stop", now - 5 * minute, now)).toBe(true);
  expect(isSyncDue("Stop", now + minute, now)).toBe(true);
  expect(isSyncDue("SessionEnd", now - 1, now)).toBe(true);
});

test("the hook does nothing on a machine that is not linked, or when its files are damaged", async () => {
  await runHook("Stop", "/missing.js");
  expect(readdirSync(directory)).toEqual(["claude"]);
  mkdirSync(join(directory, "config"));
  writeFileSync(join(directory, "config/login.json"), "{ broken");
  await runHook("Stop", "/missing.js");
  expect(readdirSync(join(directory, "config"))).toEqual(["login.json"]);
});

test("what one device uploaded does not count for another", async () => {
  await saveUploaded("first", { key: "fingerprint" });
  expect(await loadUploaded("first")).toEqual({ key: "fingerprint" });
  expect(await loadUploaded("second")).toEqual({});
  // Written by an earlier version, which did not record the device.
  writeFileSync(join(directory, "config/uploaded.json"), JSON.stringify({ key: "fingerprint" }));
  expect(await loadUploaded("first")).toEqual({});
  expect(await loadUploaded(undefined)).toEqual({});
});
