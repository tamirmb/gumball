import { expect, test } from "vitest";
import { costOf } from "../src/pricing.js";

const million = 1_000_000;
const nothing = {
  model: "claude-opus-5-6", speed: "standard", inputTokens: 0, outputTokens: 0,
  cacheReadTokens: 0, cacheWrite5mTokens: 0, cacheWrite1hTokens: 0, webSearchCount: 0,
};

test("each kind of token has its own published price", () => {
  expect(costOf({ ...nothing, inputTokens: million })).toBeCloseTo(4);
  expect(costOf({ ...nothing, outputTokens: million })).toBeCloseTo(20);
  expect(costOf({ ...nothing, cacheReadTokens: million })).toBeCloseTo(0.2);
  expect(costOf({ ...nothing, cacheWrite5mTokens: million })).toBeCloseTo(5);
  expect(costOf({ ...nothing, cacheWrite1hTokens: million })).toBeCloseTo(8);
  expect(costOf({ ...nothing, webSearchCount: 1000 })).toBeCloseTo(10);
});

test("matches the worked example on the pricing page", () => {
  const usage = { ...nothing, inputTokens: 10_000, cacheReadTokens: 40_000, outputTokens: 15_000 };
  expect(costOf(usage)).toBeCloseTo(0.348);
});

test("fast mode doubles token prices, but not web searches", () => {
  const usage = { ...nothing, speed: "fast", inputTokens: million, cacheReadTokens: million, webSearchCount: 100 };
  expect(costOf(usage)).toBeCloseTo(8 + 0.4 + 1);
});

test("release dates and context windows in a model ID do not matter", () => {
  expect(costOf({ ...nothing, model: "claude-haiku-4-5-20251001", inputTokens: million })).toBeCloseTo(1);
  expect(costOf({ ...nothing, model: "claude-sonnet-4-20250514", inputTokens: million })).toBeCloseTo(3);
  expect(costOf({ ...nothing, model: "claude-opus-5-6[1m]", inputTokens: million })).toBeCloseTo(4);
});

test("usage without a published price has no cost, rather than a cost of zero", () => {
  expect(costOf({ ...nothing, model: "claude-next-9" })).toBeUndefined();
  expect(costOf({ ...nothing, model: "constructor" })).toBeUndefined();
  expect(costOf({ ...nothing, model: "claude-haiku-5-5", speed: "fast" })).toBeUndefined();
  expect(costOf({ ...nothing, speed: "warp" })).toBeUndefined();
});
