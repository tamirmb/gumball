// The permanent copy of this program that the hook and the hourly schedule run.
// Under npx or bunx, the running file is in a cache that can disappear.
import { mkdir, readFile, realpath, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { compareVersions } from "@gumball/shared";
import { currentCommand, detectCommand, setCommand } from "./invocation.js";
import { configDirectory, readJson, writeJson } from "./storage.js";

/** Kept next to the copy, which cannot tell how the person started the original. */
interface Installed {
  version: string;
  command: string;
}

const RECORD = "program.json";

/** The ending makes it a module wherever it is, without a package.json next to it. */
export const programPath = () => join(configDirectory(), "gumball.mjs");

const loadInstalled = () => readJson<Installed>(RECORD);

async function isCopy(script: string): Promise<boolean> {
  const copy = await realpath(programPath()).catch(() => undefined);
  return copy !== undefined && copy === (await realpath(script));
}

/** Must run before any message names a command. */
export async function recognizeCommand(script: string): Promise<void> {
  const installed = (await isCopy(script)) ? await loadInstalled().catch(() => undefined) : undefined;
  setCommand(installed?.command ?? detectCommand(script, process.env.npm_command));
}

/** Copies the running program, which is a single file without dependencies, and returns the path of the copy. */
export async function installProgram(script: string, version: string): Promise<string> {
  const path = programPath();
  if (await isCopy(script)) return path;
  const temporaryPath = `${path}.${process.pid}.tmp`;
  await mkdir(configDirectory(), { recursive: true, mode: 0o700 });
  // Replaced in one step, because a hook may start it at any moment.
  await writeFile(temporaryPath, await readFile(script), { mode: 0o600 });
  await rename(temporaryPath, path);
  await writeJson(RECORD, { version, command: currentCommand() } satisfies Installed);
  return path;
}

/** Running any command of a newer version also updates the copy. Nothing is ever downloaded for this. */
export async function updateProgram(script: string, version: string): Promise<void> {
  const installed = await loadInstalled();
  if (installed && compareVersions(version, installed.version) > 0) await installProgram(script, version);
}
