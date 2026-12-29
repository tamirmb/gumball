// Made-up numbers for the home page. Nothing here comes from real people.
import type { PublicRank } from "@gumball/shared";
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

function person(rank: number, handle: string, cost: number, millionTokens: number, activeDays: number): PublicRank {
  return { rank, handle, cost, hasUnpricedUsage: false, tokens: millionTokens * MILLION, activeDays, isMe: handle === "off-by-one" };
}

export const SAMPLE_LEADERBOARD = [
  person(1, "segfault-sally", 1284.4, 1912, 29),
  person(2, "tabs-not-spaces", 973.15, 1488, 27),
  person(3, "off-by-one", 611.8, 940, 22),
  person(4, "rubber-duck", 402.35, 655, 25),
  person(5, "merge-conflict", 158.9, 241, 14),
];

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
