// The contract between the collector and the server. Objects are strict so that
// anything not listed here can never be uploaded by accident.
import * as z from "zod";

export const UPLOAD_SCHEMA_VERSION = 1;
export const MAX_BUCKETS_PER_UPLOAD = 500;

const count = z.int().nonnegative();
const label = z.string().min(1).max(200);

export const usageBucketSchema = z.strictObject({
  /** Start of the UTC hour. */
  hour: z.iso.datetime().regex(/T\d{2}:00:00Z$/),
  sessionId: label,
  model: label,
  entrypoint: label,
  speed: label,
  inputTokens: count,
  /** Includes thinking tokens. */
  outputTokens: count,
  /** Already part of outputTokens, so never add the two together. */
  thinkingTokens: count,
  cacheReadTokens: count,
  cacheWrite5mTokens: count,
  cacheWrite1hTokens: count,
  responseCount: count,
  webSearchCount: count,
  webFetchCount: count,
}).refine((bucket) => bucket.thinkingTokens <= bucket.outputTokens, {
  message: "thinkingTokens cannot exceed outputTokens",
});

export const usageUploadSchema = z.strictObject({
  schemaVersion: z.literal(UPLOAD_SCHEMA_VERSION),
  collectorVersion: label,
  parserVersion: z.int().positive(),
  buckets: z.array(usageBucketSchema).min(1).max(MAX_BUCKETS_PER_UPLOAD),
});

export type UsageBucket = z.infer<typeof usageBucketSchema>;
export type UsageUpload = z.infer<typeof usageUploadSchema>;

type TokenTotals = Pick<
  UsageBucket,
  "inputTokens" | "outputTokens" | "cacheReadTokens" | "cacheWrite5mTokens" | "cacheWrite1hTokens"
>;

export function totalTokens(bucket: TokenTotals): number {
  return (
    bucket.inputTokens +
    bucket.outputTokens +
    bucket.cacheReadTokens +
    bucket.cacheWrite5mTokens +
    bucket.cacheWrite1hTokens
  );
}
