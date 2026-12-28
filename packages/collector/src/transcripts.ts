// Reads Claude Code transcripts and extracts token counts. Message content is
// never copied out of the parsed line.
import { createReadStream } from "node:fs";
import { readdir } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import * as z from "zod";

/** Increase whenever a change here would produce different counts for the same transcript. */
export const PARSER_VERSION = 1;

const count = z.int().nonnegative();

const usageRecordSchema = z.object({
  timestamp: z.iso.datetime({ offset: true }),
  sessionId: z.string().min(1).max(200),
  requestId: z.string().optional(),
  entrypoint: z.string().min(1).max(200).default("unknown"),
  message: z.object({
    id: z.string().min(1),
    model: z.string().min(1).max(200),
    usage: z.object({
      input_tokens: count,
      output_tokens: count,
      cache_read_input_tokens: count.nullish(),
      cache_creation_input_tokens: count.nullish(),
      cache_creation: z.object({ ephemeral_1h_input_tokens: count.nullish() }).nullish(),
      output_tokens_details: z.object({ thinking_tokens: count.nullish() }).nullish(),
      server_tool_use: z
        .object({ web_search_requests: count.nullish(), web_fetch_requests: count.nullish() })
        .nullish(),
      speed: z.string().min(1).max(200).nullish(),
    }),
  }),
});

export interface TokenCounts {
  inputTokens: number;
  outputTokens: number;
  thinkingTokens: number;
  cacheReadTokens: number;
  cacheWrite5mTokens: number;
  cacheWrite1hTokens: number;
  webSearchCount: number;
  webFetchCount: number;
}

/** One model response, after merging its duplicate transcript lines. */
export interface UsageRecord {
  timestamp: number;
  sessionId: string;
  model: string;
  entrypoint: string;
  speed: string;
  counts: TokenCounts;
}

export interface ScanResult {
  records: UsageRecord[];
  fileCount: number;
  duplicateCount: number;
  /** Usage lines or files that could not be read, which may mean the format changed. */
  unreadableCount: number;
}

/** Where Claude Code keeps its settings and transcripts. */
export const claudeDirectory = () => process.env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude");

export const defaultTranscriptDirectory = () => join(claudeDirectory(), "projects");

/**
 * Splits on "\n" only. node:readline also splits on U+2028 and U+2029, which
 * can appear unescaped inside JSON strings.
 */
async function* readLines(path: string): AsyncGenerator<{ line: string; complete: boolean }> {
  let remainder = "";
  for await (const chunk of createReadStream(path, { encoding: "utf8" })) {
    const lines = (remainder + chunk).split("\n");
    remainder = lines.pop() ?? "";
    for (const line of lines) yield { line, complete: true };
  }
  if (remainder) yield { line: remainder, complete: false };
}

type ParsedLine =
  | { kind: "usage"; key: string; record: UsageRecord }
  | { kind: "ignored" }
  | { kind: "unreadable" };

function parseLine(line: string, complete: boolean): ParsedLine {
  // Most lines carry no usage, so skip them before the costlier JSON parse.
  if (!line.includes('"usage"')) return { kind: "ignored" };
  let value: any;
  try {
    value = JSON.parse(line);
  } catch {
    // Claude Code may still be writing the last line. The next scan will see all of it.
    return { kind: complete ? "unreadable" : "ignored" };
  }
  if (value?.type !== "assistant" || !value.message?.usage) return { kind: "ignored" };
  // Placeholder responses such as "<synthetic>" were never sent to a model.
  if (typeof value.message.model === "string" && value.message.model.startsWith("<")) {
    return { kind: "ignored" };
  }
  const parsed = usageRecordSchema.safeParse(value);
  if (!parsed.success) return { kind: "unreadable" };

  const { message, requestId, timestamp, sessionId, entrypoint } = parsed.data;
  const { usage } = message;
  const cacheWrite = usage.cache_creation_input_tokens ?? 0;
  const cacheWrite1h = Math.min(usage.cache_creation?.ephemeral_1h_input_tokens ?? 0, cacheWrite);
  return {
    kind: "usage",
    key: `${message.id}\n${requestId ?? ""}`,
    record: {
      timestamp: Date.parse(timestamp),
      sessionId,
      model: message.model,
      entrypoint,
      speed: usage.speed ?? "standard",
      counts: {
        inputTokens: usage.input_tokens,
        outputTokens: usage.output_tokens,
        thinkingTokens: Math.min(
          usage.output_tokens_details?.thinking_tokens ?? 0,
          usage.output_tokens,
        ),
        cacheReadTokens: usage.cache_read_input_tokens ?? 0,
        cacheWrite5mTokens: cacheWrite - cacheWrite1h,
        cacheWrite1hTokens: cacheWrite1h,
        webSearchCount: usage.server_tool_use?.web_search_requests ?? 0,
        webFetchCount: usage.server_tool_use?.web_fetch_requests ?? 0,
      },
    },
  };
}

/**
 * Combines two lines describing the same response. The earliest line decides
 * where it is counted, with ties broken by session ID so the result does not
 * depend on file order. Counts take the larger value, in case an earlier line
 * was written before the response finished.
 */
function mergeRecords(left: UsageRecord, right: UsageRecord): UsageRecord {
  const rightIsFirst =
    right.timestamp < left.timestamp ||
    (right.timestamp === left.timestamp && right.sessionId < left.sessionId);
  const counts = { ...left.counts };
  for (const name of Object.keys(counts) as (keyof TokenCounts)[]) {
    counts[name] = Math.max(counts[name], right.counts[name]);
  }
  return { ...(rightIsFirst ? right : left), counts };
}

export async function scanTranscripts(directory: string): Promise<ScanResult> {
  const entries = await readdir(directory, { recursive: true, withFileTypes: true });
  const paths = entries
    .filter((entry) => entry.isFile() && entry.name.endsWith(".jsonl"))
    .map((entry) => join(entry.parentPath, entry.name));

  const records = new Map<string, UsageRecord>();
  let duplicateCount = 0;
  let unreadableCount = 0;
  for (const path of paths) {
    try {
      for await (const { line, complete } of readLines(path)) {
        const parsed = parseLine(line, complete);
        if (parsed.kind === "unreadable") unreadableCount += 1;
        if (parsed.kind !== "usage") continue;
        const existing = records.get(parsed.key);
        if (existing) duplicateCount += 1;
        records.set(parsed.key, existing ? mergeRecords(existing, parsed.record) : parsed.record);
      }
    } catch {
      // The file was deleted or became unreadable during the scan.
      unreadableCount += 1;
    }
  }
  return { records: [...records.values()], fileCount: paths.length, duplicateCount, unreadableCount };
}
