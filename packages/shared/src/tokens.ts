// Apart from the upload schema, so that the site does not have to load Zod.
import type { UsageBucket } from "./upload.js";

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
