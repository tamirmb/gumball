// Made-up numbers for the home page. Nothing here comes from real people.
import type { GroupUsage, PersonUsage, UsageTotals } from "@gumball/shared";
import type { ModelTotal } from "./usage.js";

const MILLION = 1_000_000;

export const SAMPLE_MODELS: ModelTotal[] = [
  { model: "claude-opus-5-6", tokens: 412.6 * MILLION },
  { model: "gpt-5-codex", tokens: 236.1 * MILLION },
  { model: "gemini-2.5-pro", tokens: 141.8 * MILLION },
  { model: "qwen3-coder", tokens: 88.4 * MILLION },
  { model: "claude-haiku-5-5", tokens: 39.7 * MILLION },
  { model: "kimi-k2", tokens: 21.3 * MILLION },
];

/** Tokens per day for the hero, in millions. */
export const SAMPLE_DAYS = [
  92, 71, 104, 2, 0, 86, 98, 63, 81, 74, 12, 44, 90, 77, 59, 83, 68, 1, 14, 72, 57, 168, 97, 49, 22, 9, 116, 84, 79, 66,
];

function usage(cost: number, millionTokens: number, responses: number): UsageTotals {
  const tokens = millionTokens * MILLION;
  return {
    cost, tokens, responses, unpricedTokens: 0,
    inputTokens: tokens * 0.01, outputTokens: tokens * 0.02, cacheReadTokens: tokens * 0.9, cacheWriteTokens: tokens * 0.07,
  };
}

function person(name: string, activeDays: number, sessions: number, totals: UsageTotals, isMe = false): PersonUsage {
  return { name, nickname: null, isMe, activeDays, sessions, usage: totals };
}

export const SAMPLE_LEADERBOARD: GroupUsage = {
  timezone: "UTC",
  areIndividualsHidden: false,
  arePeopleAnonymous: false,
  people: [
    person("segfault-sally", 29, 412, usage(1284.4, 1912, 18_204)),
    person("tabs-not-spaces", 27, 366, usage(973.15, 1488, 14_920)),
    person("off-by-one", 22, 241, usage(611.8, 940, 9_310), true),
    person("rubber-duck", 25, 198, usage(402.35, 655, 7_002)),
    person("merge-conflict", 14, 87, usage(158.9, 241, 2_455)),
  ],
  filters: { models: [], apps: [] },
  overview: null,
  unusualHours: [],
};

export const SAMPLE_GROUP_MODELS = [
  { name: "Opus 5.6", value: 486.2, label: "$486.20" },
  { name: "Sonnet 5.6", value: 173.45, label: "$173.45" },
  { name: "Haiku 5.5", value: 21.1, label: "$21.10" },
];

export const SAMPLE_GROUP_APPS = [
  { name: "Terminal", value: 421.6, label: "$421.60" },
  { name: "VS Code", value: 198.05, label: "$198.05" },
  { name: "Desktop app", value: 61.1, label: "$61.10" },
];
