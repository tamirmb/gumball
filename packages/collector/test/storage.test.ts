import type { UsageBucket } from "@tokencount/shared";
import { expect, test } from "vitest";
import { createUploads } from "../src/buckets.js";
import { normalizeServerUrl } from "../src/server.js";
import { markUploaded, pruneUploaded, selectPending, uploadSinceFor, type UploadedBuckets } from "../src/storage.js";

const bucket: UsageBucket = {
  hour: "2026-12-28T15:00:00Z", sessionId: "session-a", model: "claude-opus-5-5", entrypoint: "cli",
  speed: "standard", inputTokens: 1, outputTokens: 2, thinkingTokens: 0, cacheReadTokens: 3,
  cacheWrite5mTokens: 4, cacheWrite1hTokens: 5, responseCount: 1, webSearchCount: 0, webFetchCount: 0,
};

test("only new and changed buckets are pending", () => {
  const uploaded: UploadedBuckets = {};
  expect(selectPending([bucket], uploaded)).toEqual([bucket]);
  markUploaded([bucket], uploaded);
  expect(selectPending([bucket], uploaded)).toEqual([]);
  const grown = { ...bucket, outputTokens: 9 };
  expect(selectPending([grown], uploaded)).toEqual([grown]);
  expect(pruneUploaded(uploaded, [])).toEqual({});
  expect(pruneUploaded(uploaded, [grown])).toEqual(uploaded);
});

test("a bucket counts as uploaded whatever order its fields are in", () => {
  const reordered = Object.fromEntries(Object.entries(bucket).reverse()) as UsageBucket;
  const uploaded: UploadedBuckets = {};
  markUploaded(createUploads([reordered], "0.1.0")[0]!.buckets, uploaded);
  expect(selectPending([reordered], uploaded)).toEqual([]);
});

test("a different account never receives earlier usage", () => {
  const previous = { serverUrl: "https://a.example", accountEmail: "sam@example.com", uploadSince: 0 };
  expect(uploadSinceFor(undefined, "https://a.example", "sam@example.com", 500)).toBe(0);
  expect(uploadSinceFor(previous, "https://a.example", "sam@example.com", 500)).toBe(0);
  expect(uploadSinceFor(previous, "https://a.example", "alex@example.com", 500)).toBe(500);
  expect(uploadSinceFor(previous, "https://b.example", "sam@example.com", 500)).toBe(500);
  expect(uploadSinceFor(previous, "http://localhost:5173", "dev@example.com", 500)).toBe(0);
});

test("server addresses must be encrypted unless local", () => {
  expect(normalizeServerUrl("https://tokens.example.com/path")).toBe("https://tokens.example.com");
  expect(normalizeServerUrl("http://localhost:5173")).toBe("http://localhost:5173");
  expect(() => normalizeServerUrl("http://tokens.example.com")).toThrow("https");
  expect(() => normalizeServerUrl("http://localhost.example.com")).toThrow("https");
});
