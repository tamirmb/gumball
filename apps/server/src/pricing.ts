// Published Claude API prices, used to express subscription usage as money.
// Source: https://platform.claude.com/docs/en/about-claude/pricing (checked 2026-12-28)

/** US dollars per million tokens. */
interface Price {
  input: number;
  output: number;
  cacheRead: number;
}

const PRICES: Record<string, Price> = {
  "claude-fable-5-2": { input: 8, output: 40, cacheRead: 0.2 },
  "claude-mythos-5-2": { input: 8, output: 40, cacheRead: 0.2 },
  "claude-fable-5-1": { input: 10, output: 50, cacheRead: 0.25 },
  "claude-mythos-5-1": { input: 10, output: 50, cacheRead: 0.25 },
  "claude-fable-5": { input: 10, output: 50, cacheRead: 1 },
  "claude-mythos-5": { input: 10, output: 50, cacheRead: 1 },
  "claude-opus-5-6": { input: 4, output: 20, cacheRead: 0.2 },
  "claude-opus-5-5": { input: 4, output: 20, cacheRead: 0.2 },
  "claude-opus-5": { input: 5, output: 25, cacheRead: 0.5 },
  "claude-opus-4-8": { input: 5, output: 25, cacheRead: 0.5 },
  "claude-opus-4-7": { input: 5, output: 25, cacheRead: 0.5 },
  "claude-opus-4-6": { input: 5, output: 25, cacheRead: 0.5 },
  "claude-opus-4-5": { input: 5, output: 25, cacheRead: 0.5 },
  "claude-opus-4-1": { input: 15, output: 75, cacheRead: 1.5 },
  "claude-opus-4": { input: 15, output: 75, cacheRead: 1.5 },
  "claude-sonnet-5-6": { input: 2, output: 10, cacheRead: 0.1 },
  "claude-sonnet-5-5": { input: 2, output: 10, cacheRead: 0.1 },
  "claude-sonnet-5": { input: 2, output: 10, cacheRead: 0.2 },
  "claude-sonnet-4-6": { input: 3, output: 15, cacheRead: 0.3 },
  "claude-sonnet-4-5": { input: 3, output: 15, cacheRead: 0.3 },
  "claude-sonnet-4": { input: 3, output: 15, cacheRead: 0.3 },
  // Requests with prompts over 100,000 tokens cost five times as much, but hourly
  // totals do not show the size of single requests. Those are underestimated.
  "claude-haiku-5-5": { input: 0.1, output: 0.5, cacheRead: 0.01 },
  "claude-haiku-4-5": { input: 1, output: 5, cacheRead: 0.1 },
};

/** Fast mode doubles every token price on the models that offer it. */
const FAST_MODELS = new Set([
  "claude-fable-5-2",
  "claude-mythos-5-2",
  "claude-opus-5-6",
  "claude-opus-5-5",
  "claude-opus-5",
]);
const FAST_MULTIPLIER = 2;
const CACHE_WRITE_5M_MULTIPLIER = 1.25;
const CACHE_WRITE_1H_MULTIPLIER = 2;
const DOLLARS_PER_WEB_SEARCH = 0.01;

export interface PricedUsage {
  model: string;
  speed: string;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWrite5mTokens: number;
  cacheWrite1hTokens: number;
  webSearchCount: number;
}

/** Returns US dollars, or undefined when there is no published price. */
export function costOf(usage: PricedUsage): number | undefined {
  // Some IDs carry a release date or a context window, such as "-20251001" or "[1m]".
  const model = usage.model.replace(/\[1m\]$/, "").replace(/-\d{8}$/, "");
  const price = Object.hasOwn(PRICES, model) ? PRICES[model] : undefined;
  if (!price) return undefined;
  if (usage.speed !== "standard" && !(usage.speed === "fast" && FAST_MODELS.has(model))) return undefined;
  const tokens =
    usage.inputTokens * price.input +
    usage.outputTokens * price.output +
    usage.cacheReadTokens * price.cacheRead +
    usage.cacheWrite5mTokens * price.input * CACHE_WRITE_5M_MULTIPLIER +
    usage.cacheWrite1hTokens * price.input * CACHE_WRITE_1H_MULTIPLIER;
  const multiplier = usage.speed === "fast" ? FAST_MULTIPLIER : 1;
  return (tokens * multiplier) / 1_000_000 + usage.webSearchCount * DOLLARS_PER_WEB_SEARCH;
}
