// Points managers to usage that cannot be right. Numbers come from people's own
// machines, so these are hints to ask about, and nothing stored is left out of totals.
// Only single uploads far beyond any doubt are refused.
import { totalTokens, type UnusualHour, type UsageBucket } from "@gumball/shared";

/** About twice what the largest models accept and produce in one response. */
const MOST_PROMPT_TOKENS_PER_RESPONSE = 2_000_000;
const MOST_OUTPUT_TOKENS_PER_RESPONSE = 256_000;
/** Far beyond many agents working in parallel for a whole hour. */
const MOST_RESPONSES_PER_HOUR = 20_000;
const MOST_OUTPUT_TOKENS_PER_HOUR = 20_000_000;
/** 100 agents that each send 500,000 mostly cached tokens every 20 seconds come to 9 billion. */
const MOST_PROMPT_TOKENS_PER_HOUR = 10_000_000_000;
/** Searches cost money, and a response with even 20 of them is rare. */
const MOST_WEB_SEARCHES_PER_RESPONSE = 100;
/**
 * A hint can be wrong, but refused usage is lost. So uploads are only refused far
 * beyond the hints, which also leaves room for larger models than exist today.
 */
const REFUSAL_FACTOR = 5;

interface HourOfUsage {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWrite5mTokens: number;
  cacheWrite1hTokens: number;
  responseCount: number;
}

export function findProblem(usage: HourOfUsage, factor = 1): UnusualHour["reason"] | undefined {
  const promptTokens = totalTokens(usage) - usage.outputTokens;
  if (
    promptTokens > usage.responseCount * MOST_PROMPT_TOKENS_PER_RESPONSE * factor ||
    usage.outputTokens > usage.responseCount * MOST_OUTPUT_TOKENS_PER_RESPONSE * factor
  ) {
    return "too_much_per_response";
  }
  if (
    usage.responseCount > MOST_RESPONSES_PER_HOUR * factor ||
    usage.outputTokens > MOST_OUTPUT_TOKENS_PER_HOUR * factor ||
    promptTokens > MOST_PROMPT_TOKENS_PER_HOUR * factor
  ) {
    return "too_much_per_hour";
  }
  return undefined;
}

/** For one uploaded total, which covers a single session and model in one hour. */
export function findReasonToRefuse(bucket: UsageBucket): string | undefined {
  if (bucket.webSearchCount > bucket.responseCount * MOST_WEB_SEARCHES_PER_RESPONSE) return "too_much_per_response";
  return findProblem(bucket, REFUSAL_FACTOR);
}
