// Points managers to usage that cannot be right. Numbers come from people's own
// machines, so these are hints to ask about, and nothing is ever left out of totals.
import { totalTokens, type UnusualHour } from "@tokencount/shared";

/** About twice what the largest models accept and produce in one response. */
const MOST_PROMPT_TOKENS_PER_RESPONSE = 2_000_000;
const MOST_OUTPUT_TOKENS_PER_RESPONSE = 256_000;
/** Far beyond many agents working in parallel for a whole hour. */
const MOST_RESPONSES_PER_HOUR = 20_000;
const MOST_OUTPUT_TOKENS_PER_HOUR = 20_000_000;

interface HourOfUsage {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWrite5mTokens: number;
  cacheWrite1hTokens: number;
  responseCount: number;
}

export function findProblem(usage: HourOfUsage): UnusualHour["reason"] | undefined {
  const promptTokens = totalTokens(usage) - usage.outputTokens;
  if (
    promptTokens > usage.responseCount * MOST_PROMPT_TOKENS_PER_RESPONSE ||
    usage.outputTokens > usage.responseCount * MOST_OUTPUT_TOKENS_PER_RESPONSE
  ) {
    return "too_much_per_response";
  }
  if (usage.responseCount > MOST_RESPONSES_PER_HOUR || usage.outputTokens > MOST_OUTPUT_TOKENS_PER_HOUR) {
    return "too_much_per_hour";
  }
  return undefined;
}
