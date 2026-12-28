import {
  MAX_BUCKETS_PER_UPLOAD,
  UPLOAD_SCHEMA_VERSION,
  usageUploadSchema,
  type UsageBucket,
  type UsageUpload,
} from "@tokencount/shared";
import { PARSER_VERSION, type TokenCounts, type UsageRecord } from "./transcripts.js";

const HOUR_IN_MILLISECONDS = 3_600_000;

export function createBuckets(records: UsageRecord[]): UsageBucket[] {
  const buckets = new Map<string, UsageBucket>();
  for (const { timestamp, sessionId, model, entrypoint, speed, counts } of records) {
    const hourStart = Math.floor(timestamp / HOUR_IN_MILLISECONDS) * HOUR_IN_MILLISECONDS;
    const hour = new Date(hourStart).toISOString().replace(".000Z", "Z");
    const key = JSON.stringify([hour, sessionId, model, entrypoint, speed]);
    const bucket = buckets.get(key);
    if (!bucket) {
      buckets.set(key, { hour, sessionId, model, entrypoint, speed, ...counts, responseCount: 1 });
      continue;
    }
    bucket.responseCount += 1;
    for (const name of Object.keys(counts) as (keyof TokenCounts)[]) bucket[name] += counts[name];
  }
  return [...buckets.values()].sort((left, right) => (left.hour < right.hour ? -1 : left.hour > right.hour ? 1 : 0));
}

/** Builds the exact request bodies, split to respect the server's size limit. */
export function createUploads(buckets: UsageBucket[], collectorVersion: string): UsageUpload[] {
  const uploads: UsageUpload[] = [];
  for (let start = 0; start < buckets.length; start += MAX_BUCKETS_PER_UPLOAD) {
    uploads.push(
      usageUploadSchema.parse({
        schemaVersion: UPLOAD_SCHEMA_VERSION,
        collectorVersion,
        parserVersion: PARSER_VERSION,
        buckets: buckets.slice(start, start + MAX_BUCKETS_PER_UPLOAD),
      }),
    );
  }
  return uploads;
}
