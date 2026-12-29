// What the collector remembers between runs: the linked account, which hourly
// totals the server already has, and how the last automatic sync went.
import { createHash } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import type { UsageBucket } from "@gumball/shared";
import { isLocalServer } from "./server.js";
import { PARSER_VERSION } from "./transcripts.js";

export interface Login {
  serverUrl: string;
  deviceId: string;
  deviceToken: string;
  accountEmail: string;
  /** Usage before this moment belongs to a different account and is never uploaded. */
  uploadSince: number;
}

/** Who this machine's usage was last linked to. Kept after logout. */
export type PreviousLogin = Pick<Login, "serverUrl" | "accountEmail" | "uploadSince">;

/** Bucket identity mapped to a fingerprint of its contents. */
export type UploadedBuckets = Record<string, string>;

export function configDirectory(): string {
  if (process.env.GUMBALL_CONFIG_DIR) return process.env.GUMBALL_CONFIG_DIR;
  const base =
    process.platform === "win32"
      ? process.env.APPDATA || join(homedir(), "AppData", "Roaming")
      : process.env.XDG_CONFIG_HOME || join(homedir(), ".config");
  return join(base, "gumball");
}

export async function readJson<T>(name: string): Promise<T | undefined> {
  try {
    return JSON.parse(await readFile(join(configDirectory(), name), "utf8")) as T;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw new Error(`Could not read ${join(configDirectory(), name)}: ${(error as Error).message}`);
  }
}

/** Writes to a temporary file first, so an interrupted run cannot leave half a file. */
export async function writeJson(name: string, value: unknown): Promise<void> {
  const path = join(configDirectory(), name);
  const temporaryPath = `${path}.${process.pid}.tmp`;
  await mkdir(configDirectory(), { recursive: true, mode: 0o700 });
  await writeFile(temporaryPath, JSON.stringify(value), { mode: 0o600 });
  await rename(temporaryPath, path);
}

const remove = (name: string) => rm(join(configDirectory(), name), { force: true });

export const loadLogin = () => readJson<Login>("login.json");
export const loadPreviousLogin = () => readJson<PreviousLogin>("previous-login.json");

/**
 * Stored with the device it belongs to. A background sync can still be running while
 * someone links a different account, and must not mark usage as uploaded to that one.
 */
export async function loadUploaded(deviceId: string | undefined): Promise<UploadedBuckets> {
  const saved = await readJson<{ deviceId?: string; buckets?: UploadedBuckets }>("uploaded.json");
  return (saved?.deviceId === deviceId && saved?.buckets) || {};
}
export const saveUploaded = (deviceId: string, buckets: UploadedBuckets) =>
  writeJson("uploaded.json", { deviceId, buckets });

/** Automatic syncs have nobody watching, so their outcome is kept for the status command. */
export interface AutomaticSync {
  startedAt: number;
  finishedAt?: number;
  error?: string;
}
export const loadAutomaticSync = () => readJson<AutomaticSync>("automatic-sync.json");
/** After a problem was solved by hand, so that status stops reporting it. */
export const forgetAutomaticSync = () => remove("automatic-sync.json");
export const saveAutomaticSync = (sync: AutomaticSync) => writeJson("automatic-sync.json", sync);

export async function saveLogin(login: Login): Promise<void> {
  const { serverUrl, accountEmail, uploadSince } = login;
  await remove("uploaded.json");
  if (!isLocalServer(serverUrl)) {
    await writeJson("previous-login.json", { serverUrl, accountEmail, uploadSince } satisfies PreviousLogin);
  }
  await writeJson("login.json", login);
}

export async function removeLogin(): Promise<void> {
  await remove("login.json");
  await remove("uploaded.json");
  await remove("automatic-sync.json");
}

/**
 * A machine's history belongs to the first account linked to it. Linking a
 * different account must not give it usage that was recorded before the switch.
 * Local test servers are exempt, so trying one out does not affect a real login.
 */
export function uploadSinceFor(
  previous: PreviousLogin | undefined,
  serverUrl: string,
  accountEmail: string,
  now: number,
): number {
  if (!previous || isLocalServer(serverUrl)) return 0;
  const isSameAccount = previous.serverUrl === serverUrl && previous.accountEmail === accountEmail;
  return isSameAccount ? previous.uploadSince : now;
}

function bucketKey(bucket: UsageBucket): string {
  return [bucket.hour, bucket.sessionId, bucket.model, bucket.entrypoint, bucket.speed].join("|");
}

/** Sorted, because validation can return the same bucket with its fields in another order. */
function fingerprint(bucket: UsageBucket): string {
  const fields = Object.entries(bucket).sort(([left], [right]) => (left < right ? -1 : 1));
  return createHash("sha256")
    .update(JSON.stringify([PARSER_VERSION, fields]))
    .digest("base64url")
    .slice(0, 16);
}

export function selectPending(buckets: UsageBucket[], uploaded: UploadedBuckets): UsageBucket[] {
  return buckets.filter((bucket) => uploaded[bucketKey(bucket)] !== fingerprint(bucket));
}

export function markUploaded(buckets: UsageBucket[], uploaded: UploadedBuckets): void {
  for (const bucket of buckets) uploaded[bucketKey(bucket)] = fingerprint(bucket);
}

/** Forgets buckets whose transcripts are gone, so the file does not grow forever. */
export function pruneUploaded(uploaded: UploadedBuckets, current: UsageBucket[]): UploadedBuckets {
  const keys = new Set(current.map(bucketKey));
  return Object.fromEntries(Object.entries(uploaded).filter(([key]) => keys.has(key)));
}
