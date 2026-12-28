import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { totalTokens } from "@tokencount/shared";
import { afterEach, beforeEach, expect, test } from "vitest";
import { createBuckets, createUploads } from "../src/buckets.js";
import { formatSummary } from "../src/summary.js";
import { scanTranscripts } from "../src/transcripts.js";

let directory: string;
beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), "tokencount-collector-"));
});
afterEach(() => rmSync(directory, { recursive: true }));

interface LineOptions {
  id?: string;
  timestamp?: string;
  sessionId?: string;
  model?: string;
  usage?: Record<string, unknown>;
  text?: string;
  extra?: Record<string, unknown>;
}

function line(options: LineOptions = {}): string {
  const id = options.id ?? "1";
  return JSON.stringify({
    type: "assistant",
    timestamp: options.timestamp ?? "2026-12-28T15:11:38.722Z",
    sessionId: options.sessionId ?? "session-a",
    requestId: `req_${id}`,
    entrypoint: "cli",
    cwd: "/Users/someone/secret-project",
    ...options.extra,
    message: {
      id: `msg_${id}`,
      model: options.model ?? "claude-opus-5-5",
      content: [{ type: "text", text: options.text ?? "secret reply" }],
      usage: {
        input_tokens: 2,
        output_tokens: 100,
        cache_read_input_tokens: 1000,
        cache_creation_input_tokens: 50,
        cache_creation: { ephemeral_5m_input_tokens: 20, ephemeral_1h_input_tokens: 30 },
        output_tokens_details: { thinking_tokens: 40 },
        server_tool_use: { web_search_requests: 1, web_fetch_requests: 2 },
        speed: "standard",
        ...options.usage,
      },
    },
  });
}

function write(path: string, ...lines: string[]) {
  const fullPath = join(directory, path);
  mkdirSync(dirname(fullPath), { recursive: true });
  writeFileSync(fullPath, lines.join("\n") + "\n");
}

async function scanBuckets() {
  const scan = await scanTranscripts(directory);
  return { scan, buckets: createBuckets(scan.records) };
}

test("counts each field once and does not add thinking tokens to the total", async () => {
  write("project/a.jsonl", line());
  const { buckets } = await scanBuckets();
  expect(buckets).toEqual([
    {
      hour: "2026-12-28T15:00:00Z",
      sessionId: "session-a",
      model: "claude-opus-5-5",
      entrypoint: "cli",
      speed: "standard",
      inputTokens: 2,
      outputTokens: 100,
      thinkingTokens: 40,
      cacheReadTokens: 1000,
      cacheWrite5mTokens: 20,
      cacheWrite1hTokens: 30,
      responseCount: 1,
      webSearchCount: 1,
      webFetchCount: 2,
    },
  ]);
  expect(totalTokens(buckets[0]!)).toBe(1152);
});

test("merges duplicate lines, keeping the finished counts", async () => {
  write("project/a.jsonl", line({ usage: { output_tokens: 5, output_tokens_details: null } }), line(), line());
  const { scan, buckets } = await scanBuckets();
  expect(scan.duplicateCount).toBe(2);
  expect(buckets).toHaveLength(1);
  expect(buckets[0]).toMatchObject({ outputTokens: 100, responseCount: 1 });
});

test("counts a response copied into another session once, whatever the file order", async () => {
  write("project/1.jsonl", line({ sessionId: "session-b" }));
  write("project/2.jsonl", line({ sessionId: "session-a" }));
  const first = (await scanBuckets()).buckets;
  write("project/1.jsonl", line({ sessionId: "session-a" }));
  write("project/2.jsonl", line({ sessionId: "session-b" }));
  expect((await scanBuckets()).buckets).toEqual(first);
  expect(first).toHaveLength(1);
});

test("includes nested subagent transcripts", async () => {
  write("project/a.jsonl", line());
  write("project/session-a/subagents/agent-1.jsonl", line({ id: "2", model: "claude-haiku-5-5" }));
  expect((await scanBuckets()).buckets.map((bucket) => bucket.model).sort()).toEqual([
    "claude-haiku-5-5",
    "claude-opus-5-5",
  ]);
});

test("splits usage by UTC hour", async () => {
  write(
    "project/a.jsonl",
    line({ id: "1", timestamp: "2026-12-28T15:59:59.999Z" }),
    line({ id: "2", timestamp: "2026-12-28T16:00:00.000Z" }),
    line({ id: "3", timestamp: "2026-12-28T16:30:00.000Z" }),
  );
  expect((await scanBuckets()).buckets.map(({ hour, responseCount }) => [hour, responseCount])).toEqual([
    ["2026-12-28T15:00:00Z", 1],
    ["2026-12-28T16:00:00Z", 2],
  ]);
});

test("ignores a line still being written but reports broken ones", async () => {
  write("project/a.jsonl", line());
  writeFileSync(join(directory, "project/partial.jsonl"), line({ id: "2" }).slice(0, -10));
  expect((await scanBuckets()).scan).toMatchObject({ unreadableCount: 0, records: [{}] });
  write("project/broken.jsonl", line({ id: "3" }).slice(0, -10), line({ id: "4", usage: { input_tokens: "many" } }));
  expect((await scanBuckets()).scan).toMatchObject({ unreadableCount: 2, records: [{}] });
});

test("handles older records, placeholders and unusual text", async () => {
  write(
    "project/a.jsonl",
    line({ id: "1", usage: { cache_creation: undefined, output_tokens_details: undefined, speed: undefined } }),
    line({ id: "2", model: "<synthetic>" }),
    line({ id: "3", text: "separators \u2028 and \u2029 and emoji 🎉".repeat(5000) }),
    JSON.stringify({ type: "user", message: { content: 'someone typed "usage"' } }),
  );
  const { scan, buckets } = await scanBuckets();
  expect(scan.unreadableCount).toBe(0);
  expect(buckets).toHaveLength(1);
  expect(buckets[0]).toMatchObject({ responseCount: 2, cacheWrite5mTokens: 70, cacheWrite1hTokens: 30 });
});

test("uploads contain no message text or paths and respect the size limit", async () => {
  write(
    "secret-project/a.jsonl",
    ...Array.from({ length: 501 }, (_, index) => line({ id: String(index), sessionId: `session-${index}` })),
  );
  const uploads = createUploads((await scanBuckets()).buckets, "0.1.0");
  expect(uploads.map((upload) => upload.buckets.length)).toEqual([500, 1]);
  expect(JSON.stringify(uploads)).not.toMatch(/secret|msg_|req_/);
  const bucket = uploads[0]!.buckets[0]!;
  expect(() => createUploads([{ ...bucket, cwd: "/secret" } as typeof bucket], "0.1.0")).toThrow();
});

test("summary totals add up across days and models", async () => {
  write(
    "project/a.jsonl",
    line({ id: "1" }),
    line({ id: "2", model: "claude-haiku-5-5" }),
    line({ id: "3", timestamp: "2026-12-20T15:00:00.000Z" }),
  );
  const summary = formatSummary((await scanBuckets()).buckets, "day").split("\n");
  expect(summary).toHaveLength(7);
  expect(summary.at(-1)).toMatch(/^Total\s+3\s+6\s+300\s+3,000\s+150\s+3,456$/);
});
