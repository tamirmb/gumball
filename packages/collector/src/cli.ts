#!/usr/bin/env node
import { parseArgs } from "node:util";
import packageJson from "../package.json" with { type: "json" };
import { createBuckets, createUploads } from "./buckets.js";
import { formatSummary } from "./summary.js";
import { defaultTranscriptDirectory, scanTranscripts } from "./transcripts.js";

const USAGE = `Usage: tokencount sync --dry-run [--by day|hour] [--json]

  --dry-run   Show what would be uploaded without sending anything
  --by        Group the summary by local day (default) or hour
  --json      Print the exact upload contents instead of a summary
`;

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

function parseCommand() {
  try {
    return parseArgs({
      allowPositionals: true,
      options: {
        "dry-run": { type: "boolean", default: false },
        by: { type: "string", default: "day" },
        json: { type: "boolean", default: false },
        help: { type: "boolean", short: "h", default: false },
      },
    });
  } catch (error) {
    fail(`${(error as Error).message}\n\n${USAGE}`);
  }
}

const { positionals, values } = parseCommand();
if (values.help) {
  console.log(USAGE);
  process.exit(0);
}
if (positionals.length !== 1 || positionals[0] !== "sync") fail(USAGE);
if (!values["dry-run"]) fail("Uploading is not available yet. Use: tokencount sync --dry-run");
if (values.by !== "day" && values.by !== "hour") fail("--by must be day or hour");

const directory = defaultTranscriptDirectory();
const scan = await scanTranscripts(directory).catch((error: Error) =>
  fail(`Could not read Claude Code transcripts in ${directory}: ${error.message}`),
);
const buckets = createBuckets(scan.records);
const uploads = createUploads(buckets, packageJson.version);

if (values.json) {
  console.log(JSON.stringify(uploads, null, 2));
} else if (buckets.length === 0) {
  console.log(`No usage found in ${directory}`);
} else {
  console.log(formatSummary(buckets, values.by));
  console.log(
    `\n${scan.fileCount} transcripts read, ${scan.duplicateCount} duplicate records ignored, ` +
      `${buckets.length} hourly totals ready. Dry run: nothing was sent.`,
  );
}
if (scan.unreadableCount > 0) {
  console.error(
    `Warning: ${scan.unreadableCount} usage records or files could not be read, so totals may be too low.`,
  );
}
