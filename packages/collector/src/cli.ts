#!/usr/bin/env node
import { spawn } from "node:child_process";
import { hostname } from "node:os";
import { parseArgs } from "node:util";
import packageJson from "../package.json" with { type: "json" };
import { createBuckets, createUploads } from "./buckets.js";
import { findStableNode, HOOK_COMMAND, installHook, isHookInstalled, runHook, uninstallHook } from "./hook.js";
import { installSchedule, isScheduleInstalled, uninstallSchedule } from "./schedule.js";
import {
  fetchStatus,
  normalizeServerUrl,
  requestDeviceCode,
  revokeDevice,
  sendUsage,
  ServerError,
  waitForApproval,
} from "./server.js";
import {
  loadAutomaticSync,
  loadLogin,
  loadPreviousLogin,
  loadUploaded,
  markUploaded,
  pruneUploaded,
  removeLogin,
  saveAutomaticSync,
  saveLogin,
  saveUploaded,
  selectPending,
  uploadSinceFor,
  type Login,
} from "./storage.js";
import { formatSummary } from "./summary.js";
import { defaultTranscriptDirectory, scanTranscripts } from "./transcripts.js";

const USAGE = `Gumball: group leaderboards for Claude Code usage

Usage: gumball <command>

  login --server <url>   Link this machine to your account
    --name <name>        Name for this machine (default: its hostname)
    --no-browser         Print the approval link without opening it
  sync                   Upload new usage
    --dry-run            Show your usage without sending anything
    --by day|hour        Group the dry run by local day (default) or hour
    --json               With --dry-run, print the exact contents of the next upload
  install-hook           Sync automatically while you use Claude Code
  uninstall-hook         Remove that hook
  install-schedule       Sync every hour, even where Claude Code hooks are blocked
  uninstall-schedule     Remove that schedule
  status                 Show the linked account and what is waiting to upload
  logout                 Unlink this machine
`;

function parseCommand() {
  try {
    return parseArgs({
      allowPositionals: true,
      options: {
        server: { type: "string" },
        name: { type: "string" },
        "no-browser": { type: "boolean", default: false },
        "dry-run": { type: "boolean", default: false },
        by: { type: "string", default: "day" },
        automatic: { type: "boolean", default: false },
        json: { type: "boolean", default: false },
        help: { type: "boolean", short: "h", default: false },
      },
    });
  } catch (error) {
    throw new Error(`${(error as Error).message}\n\n${USAGE}`);
  }
}

/** This program's own path, which the hook and background syncs start again. */
const script = process.argv[1]!;

type Options = ReturnType<typeof parseCommand>["values"];

function openBrowser(url: string): void {
  const [command, ...prefix] =
    process.platform === "darwin"
      ? ["open"]
      : process.platform === "win32"
        ? ["rundll32", "url.dll,FileProtocolHandler"]
        : ["xdg-open"];
  // The link is always printed too, so a failure here is not worth reporting.
  spawn(command!, [...prefix, url], { stdio: "ignore", detached: true }).on("error", () => {}).unref();
}

async function requireLogin() {
  const login = await loadLogin();
  if (!login) throw new Error("This machine is not linked yet. Run: gumball login --server <url>");
  return login;
}

async function collect(login: Login | undefined) {
  const directory = defaultTranscriptDirectory();
  const scan = await scanTranscripts(directory).catch((error: Error) => {
    throw new Error(`Could not read Claude Code transcripts in ${directory}: ${error.message}`);
  });
  if (scan.unreadableCount > 0) {
    console.error(
      `Warning: ${scan.unreadableCount} usage records or files could not be read, so totals may be too low.`,
    );
  }
  const buckets = createBuckets(scan.records.filter((record) => record.timestamp >= (login?.uploadSince ?? 0)));
  const uploaded = await loadUploaded(login?.deviceId);
  return { directory, scan, buckets, uploaded, pending: selectPending(buckets, uploaded) };
}

async function login(options: Options) {
  if (!options.server) throw new Error("Missing the server address. Use: gumball login --server <url>");
  const existing = await loadLogin();
  if (existing) {
    throw new Error(`Already linked to ${existing.accountEmail}. Run gumball logout first.`);
  }
  const serverUrl = normalizeServerUrl(options.server);
  const code = await requestDeviceCode(serverUrl);
  const approvalUrl = new URL(code.verification_uri_complete, serverUrl);
  if (approvalUrl.origin !== serverUrl) throw new Error("The server returned an unexpected approval link.");
  console.log(`Approve this login in your browser:\n  ${approvalUrl.href}\n\nCheck that it shows this code: ${code.user_code}`);
  if (!options["no-browser"]) openBrowser(approvalUrl.href);

  const linked = await waitForApproval(serverUrl, code, options.name ?? hostname());
  const uploadSince = uploadSinceFor(await loadPreviousLogin(), serverUrl, linked.accountEmail, Date.now());
  await saveLogin({ serverUrl, ...linked, uploadSince });
  console.log(`\nLinked to ${linked.accountEmail}.`);
  if (uploadSince > 0) {
    console.log("This machine was linked to a different account before, so its earlier usage will not be uploaded.");
  }
  console.log("Next, run gumball sync to upload your usage, then gumball install-hook to keep it up to date.");
}

async function dryRun(options: Options) {
  if (options.by !== "day" && options.by !== "hour") throw new Error("--by must be day or hour");
  const { directory, scan, buckets, pending } = await collect(await loadLogin());
  if (options.json) {
    console.log(JSON.stringify(createUploads(pending, packageJson.version), null, 2));
    return;
  }
  if (buckets.length === 0) {
    console.log(`No usage found in ${directory}`);
    return;
  }
  console.log(formatSummary(buckets, options.by));
  console.log(
    `\n${scan.fileCount} transcripts read, ${scan.duplicateCount} duplicate records ignored. ` +
      `${pending.length} of ${buckets.length} hourly totals are waiting to upload. Dry run: nothing was sent.`,
  );
}

async function sync() {
  const login = await requireLogin();
  const { buckets, uploaded, pending } = await collect(login);
  let acceptedCount = 0;
  let rejectedCount = 0;
  for (const upload of createUploads(pending, packageJson.version)) {
    const result = await sendUsage(login.serverUrl, login.deviceToken, upload);
    const rejected = new Set(result.rejected.map(({ index }) => index));
    markUploaded(upload.buckets.filter((_, index) => !rejected.has(index)), uploaded);
    // Saved after every request, so an interrupted sync continues where it stopped.
    await saveUploaded(login.deviceId, pruneUploaded(uploaded, buckets));
    acceptedCount += result.accepted;
    rejectedCount += rejected.size;
  }
  console.log(pending.length === 0 ? "Already up to date." : `Uploaded ${acceptedCount} hourly totals.`);
  if (rejectedCount > 0) {
    console.error(`Warning: ${rejectedCount} had an impossible date. Check this machine's clock.`);
  }
}

async function status() {
  const saved = await requireLogin();
  const remote = await fetchStatus(saved.serverUrl, saved.deviceToken);
  const { pending } = await collect(saved);
  console.log(`Account:    ${remote.accountEmail}`);
  console.log(`Server:     ${saved.serverUrl}`);
  console.log(`Device:     ${remote.deviceName}`);
  console.log(`Last sync:  ${remote.lastSyncAt ? new Date(remote.lastSyncAt).toLocaleString() : "never"}`);
  console.log(`Waiting:    ${pending.length} hourly totals`);
  console.log(`Automatic:  ${await describeAutomaticSync()}`);
}

async function describeAutomaticSync(): Promise<string> {
  const ways = [...((await isHookInstalled()) ? ["hook"] : []), ...((await isScheduleInstalled()) ? ["hourly"] : [])];
  if (ways.length === 0) return "off. Turn it on with: gumball install-hook";
  const on = `on (${ways.join(" and ")})`;
  const last = await loadAutomaticSync();
  if (!last?.finishedAt) return `${on}, has not finished a sync yet`;
  const time = new Date(last.finishedAt).toLocaleString();
  return last.error ? `${on}, but failed at ${time}: ${last.error}` : `${on}, last ran at ${time}`;
}

async function automaticSync() {
  const startedAt = Date.now();
  const error = await sync().then(() => undefined, (reason: Error) => reason.message);
  // Logging out in the meantime also ends automatic sync.
  if (await loadLogin()) await saveAutomaticSync({ startedAt, finishedAt: Date.now(), error });
}

async function turnOnAutomaticSync() {
  await requireLogin();
  const { path, isBlocked } = await installHook(script);
  console.log(`Automatic sync is on. Added a hook to ${path}`);
  console.log("It runs in the background when Claude Code finishes an answer, at most every 5 minutes, and when a session ends.");
  if (isBlocked) {
    console.error("Warning: your Claude Code settings block hooks like this one, so it will not run. Use gumball install-schedule instead.");
  }
}

async function turnOffAutomaticSync() {
  const { path } = await uninstallHook();
  console.log(`The hook is off. ${path} no longer contains it.`);
}

async function turnOnSchedule() {
  await requireLogin();
  const { path } = await installSchedule([await findStableNode(), script, "sync", "--automatic"]);
  console.log(`Hourly sync is on. Added ${path}`);
}

async function turnOffSchedule() {
  await uninstallSchedule();
  console.log("Hourly sync is off.");
}

async function logout() {
  const saved = await requireLogin();
  try {
    await revokeDevice(saved.serverUrl, saved.deviceToken);
  } catch (error) {
    // 401 means the device was already revoked, which is what we want.
    if (!(error instanceof ServerError && error.status === 401)) {
      console.error(`Warning: ${(error as Error).message}\nAlso remove this device on the website.`);
    }
  }
  await removeLogin();
  console.log("This machine is no longer linked.");
}

async function run() {
  if (process.argv[2] === HOOK_COMMAND) return runHook(process.argv[3], script);
  const { positionals, values } = parseCommand();
  if (values.help) return console.log(USAGE);
  const command = positionals.length === 1 ? positionals[0] : undefined;
  if (command === "login") return login(values);
  if (command === "sync") return values["dry-run"] ? dryRun(values) : values.automatic ? automaticSync() : sync();
  if (command === "install-hook") return turnOnAutomaticSync();
  if (command === "uninstall-hook") return turnOffAutomaticSync();
  if (command === "install-schedule") return turnOnSchedule();
  if (command === "uninstall-schedule") return turnOffSchedule();
  if (command === "status") return status();
  if (command === "logout") return logout();
  throw new Error(USAGE);
}

run().catch((error: Error) => {
  console.error(error.message);
  process.exitCode = 1;
});
