// Automatic sync: adds a hook to Claude Code's settings, and decides what to do
// when Claude Code runs it.
import { execFile, spawn } from "node:child_process";
import { chmod, mkdir, readFile, realpath, rename, stat, writeFile } from "node:fs/promises";
import { delimiter, dirname, join } from "node:path";
import { promisify } from "node:util";
import { compareVersions } from "@gumball/shared";
import { loadAutomaticSync, loadLogin, saveAutomaticSync } from "./storage.js";
import { claudeDirectory } from "./transcripts.js";

/** Also how our own hooks are recognized, so it must stay the same and be unique. */
export const HOOK_COMMAND = "run-gumball-hook";
/** Stop runs after every answer, SessionEnd when a session closes. */
const EVENTS = ["Stop", "SessionEnd"] as const;
/** Matches "engines" in package.json. */
const OLDEST_NODE = "22.13.0";
const SHORTEST_PAUSE_IN_MILLISECONDS = 5 * 60_000;

interface Handler {
  type: string;
  command?: string;
  args?: string[];
}
interface HookGroup {
  hooks?: Handler[];
}
export interface Settings {
  disableAllHooks?: boolean;
  allowManagedHooksOnly?: boolean;
  hooks?: Record<string, HookGroup[]>;
  [key: string]: unknown;
}

const isOurs = (handler: Handler) => Array.isArray(handler.args) && handler.args.includes(HOOK_COMMAND);

export const hasHooks = (settings: Settings) =>
  EVENTS.every((event) => settings.hooks?.[event]?.some((group) => group.hooks?.some(isOurs)));

/** Leaves every other setting and hook as it was. */
export function withoutHooks(settings: Settings): Settings {
  if (!settings.hooks) return settings;
  const hooks = Object.entries(settings.hooks).flatMap(([event, groups]) => {
    if (!groups.some((group) => group.hooks?.some(isOurs))) return [[event, groups] as const];
    const remaining = groups
      .map((group) => ({ ...group, hooks: group.hooks?.filter((handler) => !isOurs(handler)) }))
      .filter((group) => group.hooks?.length !== 0);
    return remaining.length > 0 ? [[event, remaining] as const] : [];
  });
  const { hooks: _, ...rest } = settings;
  return hooks.length > 0 ? { ...settings, hooks: Object.fromEntries(hooks) } : rest;
}

export function withHooks(settings: Settings, node: string, script: string): Settings {
  const cleaned = withoutHooks(settings);
  const hooks = { ...cleaned.hooks };
  for (const event of EVENTS) {
    // With "args", no shell is involved, so paths need no quoting on any system.
    const handler = { type: "command", command: node, args: [script, HOOK_COMMAND, event], timeout: 10 };
    hooks[event] = [...(hooks[event] ?? []), { hooks: [handler] }];
  }
  return { ...cleaned, hooks };
}

const settingsPath = () => join(claudeDirectory(), "settings.json");

async function readSettings(path: string): Promise<{ text: string; settings: Settings }> {
  let text: string;
  try {
    text = await readFile(path, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return { text: "", settings: {} };
    throw error;
  }
  try {
    const settings = text.trim() ? JSON.parse(text) : {};
    if (typeof settings !== "object" || settings === null || Array.isArray(settings)) throw new Error("not an object");
    return { text, settings };
  } catch (error) {
    throw new Error(`${path} is not valid JSON, so it was left unchanged: ${(error as Error).message}`);
  }
}

async function changeSettings(change: (settings: Settings) => Settings): Promise<{ path: string; settings: Settings }> {
  // People often keep this file elsewhere behind a link. Replace the file, not the link.
  const path = await realpath(settingsPath()).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return settingsPath();
    throw error;
  });
  const { text, settings } = await readSettings(path);
  const changed = change(settings);
  const indentation = /^[ \t]+(?=")/m.exec(text)?.[0] ?? "  ";
  const newText = JSON.stringify(changed, null, indentation) + (text === "" || text.endsWith("\n") ? "\n" : "");
  if (JSON.stringify(changed) !== JSON.stringify(settings)) {
    const temporaryPath = `${path}.${process.pid}.tmp`;
    await mkdir(dirname(path), { recursive: true });
    const mode = await stat(path).then((file) => file.mode & 0o777, () => 0o600);
    await writeFile(temporaryPath, newText, { mode });
    await chmod(temporaryPath, mode);
    await rename(temporaryPath, path);
  }
  return { path, settings: changed };
}

async function isUsableNode(path: string): Promise<boolean> {
  const { stdout } = await promisify(execFile)(path, ["--version"], { timeout: 5000 }).catch(() => ({ stdout: "" }));
  return /^v\d/.test(stdout) && compareVersions(stdout.trim().slice(1), OLDEST_NODE) >= 0;
}

/**
 * Finds the program that runs the hook later. Package managers keep Node in a folder
 * named after its version, which disappears on the next upgrade, so this prefers the
 * link on PATH that points there. Bun can put itself on PATH as "node", in a temporary
 * folder. In that case this looks for a real Node, and otherwise settles for Bun.
 */
export async function findStableNode(): Promise<string> {
  const current = await realpath(process.execPath);
  const isBun = process.versions.bun !== undefined;
  for (const directory of (process.env.PATH ?? "").split(delimiter)) {
    if (!directory) continue;
    const candidate = join(directory, process.platform === "win32" ? "node.exe" : "node");
    const target = await realpath(candidate).catch(() => undefined);
    if (target === undefined) continue;
    if (isBun ? target !== current && (await isUsableNode(candidate)) : target === current) return candidate;
  }
  return isBun ? current : process.execPath;
}

/** Company settings can block hooks that people add themselves. */
export async function areOwnHooksBlocked(): Promise<boolean> {
  const { settings } = await readSettings(settingsPath());
  if (settings.disableAllHooks) return true;
  const directory = {
    darwin: "/Library/Application Support/ClaudeCode",
    win32: "C:\\Program Files\\ClaudeCode",
  }[process.platform as string] ?? "/etc/claude-code";
  const managed = await readSettings(join(directory, "managed-settings.json")).catch(() => undefined);
  return Boolean(managed?.settings.allowManagedHooksOnly || managed?.settings.disableAllHooks);
}

export async function installHook(script: string) {
  const node = await findStableNode();
  const { path } = await changeSettings((current) => withHooks(current, node, script));
  return { path, isBlocked: await areOwnHooksBlocked() };
}

export const uninstallHook = () => changeSettings(withoutHooks);

export async function isHookInstalled(): Promise<boolean> {
  return hasHooks((await readSettings(settingsPath())).settings);
}

export function isSyncDue(event: string | undefined, lastStartedAt: number | undefined, now: number): boolean {
  if (event !== "Stop" || lastStartedAt === undefined) return true;
  // A start in the future means the clock was changed, so it says nothing.
  return lastStartedAt > now || now - lastStartedAt >= SHORTEST_PAUSE_IN_MILLISECONDS;
}

/**
 * Runs inside Claude Code, so it only starts a separate process and returns. It
 * must stay silent and never fail, whatever happens.
 */
export async function runHook(event: string | undefined, script: string): Promise<void> {
  try {
    // Claude Code on the web is not counted.
    if (process.env.CLAUDE_CODE_REMOTE === "true") return;
    if (!(await loadLogin())) return;
    const now = Date.now();
    const previous = await loadAutomaticSync().catch(() => undefined);
    if (!isSyncDue(event, previous?.startedAt, now)) return;
    await saveAutomaticSync({ ...previous, startedAt: now });
    spawn(process.execPath, [script, "sync", "--automatic"], { detached: true, stdio: "ignore", windowsHide: true })
      .on("error", () => {})
      .unref();
  } catch {
    // The next sync tries again, and status shows when the last one worked.
  }
}
