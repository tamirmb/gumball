#!/usr/bin/env node
import { spawn } from "node:child_process";
import { hostname } from "node:os";
import { parseArgs } from "node:util";
import packageJson from "../package.json" with { type: "json" };
import { createBuckets, createUploads } from "./buckets.js";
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
  loadLogin,
  loadPreviousLogin,
  loadUploaded,
  markUploaded,
  pruneUploaded,
  removeLogin,
  saveLogin,
  saveUploaded,
  selectPending,
  uploadSinceFor,
} from "./storage.js";
import { formatSummary } from "./summary.js";
import { defaultTranscriptDirectory, scanTranscripts } from "./transcripts.js";

const USAGE = `Usage: tokencount <command>

  login --server <url>   Link this machine to your account
    --name <name>        Name for this machine (default: its hostname)
    --no-browser         Print the approval link without opening it
  sync                   Upload new usage
    --dry-run            Show your usage without sending anything
    --by day|hour        Group the dry run by local day (default) or hour
    --json               With --dry-run, print the exact contents of the next upload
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
        json: { type: "boolean", default: false },
        help: { type: "boolean", short: "h", default: false },
      },
    });
  } catch (error) {
    throw new Error(`${(error as Error).message}\n\n${USAGE}`);
  }
}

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
  if (!login) throw new Error("This machine is not linked yet. Run: tokencount login --server <url>");
  return login;
}

async function collect(uploadSince: number) {
  const directory = defaultTranscriptDirectory();
  const scan = await scanTranscripts(directory).catch((error: Error) => {
    throw new Error(`Could not read Claude Code transcripts in ${directory}: ${error.message}`);
  });
  if (scan.unreadableCount > 0) {
    console.error(
      `Warning: ${scan.unreadableCount} usage records or files could not be read, so totals may be too low.`,
    );
  }
  const buckets = createBuckets(scan.records.filter((record) => record.timestamp >= uploadSince));
  const uploaded = await loadUploaded();
  return { directory, scan, buckets, uploaded, pending: selectPending(buckets, uploaded) };
}

async function login(options: Options) {
  if (!options.server) throw new Error("Missing the server address. Use: tokencount login --server <url>");
  const existing = await loadLogin();
  if (existing) {
    throw new Error(`Already linked to ${existing.accountEmail}. Run tokencount logout first.`);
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
  console.log("Run tokencount sync to upload your usage.");
}

async function dryRun(options: Options) {
  if (options.by !== "day" && options.by !== "hour") throw new Error("--by must be day or hour");
  const { directory, scan, buckets, pending } = await collect((await loadLogin())?.uploadSince ?? 0);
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
  const { serverUrl, deviceToken, uploadSince } = await requireLogin();
  const { buckets, uploaded, pending } = await collect(uploadSince);
  let acceptedCount = 0;
  let rejectedCount = 0;
  for (const upload of createUploads(pending, packageJson.version)) {
    const result = await sendUsage(serverUrl, deviceToken, upload);
    const rejected = new Set(result.rejected.map(({ index }) => index));
    markUploaded(upload.buckets.filter((_, index) => !rejected.has(index)), uploaded);
    // Saved after every request, so an interrupted sync continues where it stopped.
    await saveUploaded(pruneUploaded(uploaded, buckets));
    acceptedCount += result.accepted;
    rejectedCount += rejected.size;
  }
  console.log(pending.length === 0 ? "Already up to date." : `Uploaded ${acceptedCount} hourly totals.`);
  if (rejectedCount > 0) {
    console.error(`Warning: ${rejectedCount} were dated in the future. Check this machine's clock.`);
  }
}

async function status() {
  const saved = await requireLogin();
  const remote = await fetchStatus(saved.serverUrl, saved.deviceToken);
  const { pending } = await collect(saved.uploadSince);
  console.log(`Account:    ${remote.accountEmail}`);
  console.log(`Server:     ${saved.serverUrl}`);
  console.log(`Device:     ${remote.deviceName}`);
  console.log(`Last sync:  ${remote.lastSyncAt ? new Date(remote.lastSyncAt).toLocaleString() : "never"}`);
  console.log(`Waiting:    ${pending.length} hourly totals`);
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
  const { positionals, values } = parseCommand();
  if (values.help) return console.log(USAGE);
  const command = positionals.length === 1 ? positionals[0] : undefined;
  if (command === "login") return login(values);
  if (command === "sync") return values["dry-run"] ? dryRun(values) : sync();
  if (command === "status") return status();
  if (command === "logout") return logout();
  throw new Error(USAGE);
}

run().catch((error: Error) => {
  console.error(error.message);
  process.exitCode = 1;
});
