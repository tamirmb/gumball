import type { HourlyUsage, UsageBucket } from "@gumball/shared";
import { expect, test } from "vitest";
import { usageBuckets, user } from "../src/db/schema.js";
import { database, linkDevice, send, signIn, status } from "./helpers.js";

const hour = new Date(Math.floor(Date.now() / 3_600_000) * 3_600_000).toISOString().replace(".000Z", "Z");
const bucket: UsageBucket = {
  hour, sessionId: "session-a", model: "claude-opus-5-5", entrypoint: "cli", speed: "standard",
  inputTokens: 10, outputTokens: 20, thinkingTokens: 5, cacheReadTokens: 30, cacheWrite5mTokens: 40,
  cacheWrite1hTokens: 50, responseCount: 1, webSearchCount: 0, webFetchCount: 0,
};

function upload(token: string, buckets: unknown[], parserVersion = 1) {
  return send(
    "POST",
    "/api/v1/usage",
    { schemaVersion: 1, collectorVersion: "0.1.0", parserVersion, buckets },
    { Authorization: `Bearer ${token}` },
  );
}

const stored = () => database.select().from(usageBuckets).all();

test("repeated and out-of-order uploads keep the largest counts", async () => {
  const { deviceToken } = await linkDevice(await signIn("sam"));
  const grown = { ...bucket, outputTokens: 200, responseCount: 3 };
  for (const version of [bucket, grown, bucket, grown]) {
    const response = await upload(deviceToken, [version]);
    expect(await response.json()).toEqual({ accepted: 1, rejected: [] });
  }
  expect(stored()).toHaveLength(1);
  expect(stored()[0]).toMatchObject({ inputTokens: 10, outputTokens: 200, responseCount: 3 });
  expect((await (await status(deviceToken)).json()).lastSyncAt).not.toBeNull();
});

test("reinstalling the collector does not count usage twice", async () => {
  const cookie = await signIn("sam");
  const first = await linkDevice(cookie);
  await upload(first.deviceToken, [bucket]);
  const second = await linkDevice(cookie);
  await upload(second.deviceToken, [bucket]);
  expect(stored()).toHaveLength(1);
  expect(stored()[0]?.deviceId).toBe(second.deviceId);
});

test("a newer parser corrects counts and an older one cannot undo that", async () => {
  const { deviceToken } = await linkDevice(await signIn("sam"));
  await upload(deviceToken, [bucket], 1);
  await upload(deviceToken, [{ ...bucket, outputTokens: 7 }], 2);
  await upload(deviceToken, [{ ...bucket, outputTokens: 999 }], 1);
  expect(stored()[0]).toMatchObject({ outputTokens: 7, parserVersion: 2 });
});

test("rejects impossible hours without losing the valid ones", async () => {
  const { deviceToken } = await linkDevice(await signIn("sam"));
  const response = await upload(deviceToken, [
    { ...bucket, hour: "2099-01-01T00:00:00Z" }, bucket, { ...bucket, hour: "0001-01-01T00:00:00Z" },
  ]);
  expect(await response.json()).toEqual({
    accepted: 1, rejected: [{ index: 0, reason: "hour_in_future" }, { index: 2, reason: "hour_too_old" }],
  });
  expect(stored()).toHaveLength(1);
});

test.each([
  ["an unknown field", { ...bucket, cwd: "/secret" }],
  ["a negative count", { ...bucket, inputTokens: -1 }],
  ["more thinking than output", { ...bucket, thinkingTokens: 21 }],
  ["a time that is not a whole hour", { ...bucket, hour: "2026-12-28T15:30:00Z" }],
])("rejects %s", async (_description, invalid) => {
  const { deviceToken } = await linkDevice(await signIn("sam"));
  expect((await upload(deviceToken, [invalid])).status).toBe(400);
  expect(stored()).toHaveLength(0);
});

test("uploading needs an active device token, not a browser session", async () => {
  const cookie = await signIn("sam");
  const { deviceToken } = await linkDevice(cookie);
  expect((await send("POST", "/api/v1/usage", { buckets: [bucket] }, { Cookie: cookie })).status).toBe(401);
  const headers = { Authorization: `Bearer ${deviceToken}` };
  expect((await send("DELETE", "/api/v1/collector/device", undefined, headers)).status).toBe(204);
  expect((await upload(deviceToken, [bucket])).status).toBe(401);
});

test("people see only their own usage and devices", async () => {
  const sam = await signIn("sam");
  const alex = await signIn("alex");
  const samDevice = await linkDevice(sam);
  const alexDevice = await linkDevice(alex);
  await upload(samDevice.deviceToken, [bucket, { ...bucket, sessionId: "session-b" }]);
  await upload(alexDevice.deviceToken, [{ ...bucket, inputTokens: 1000 }]);

  const usage = async (cookie: string) =>
    (await (await send("GET", "/api/v1/me/usage", undefined, { Cookie: cookie })).json()) as HourlyUsage[];
  expect(await usage(sam)).toMatchObject([{ inputTokens: 20, responseCount: 2 }]);
  expect(await usage(alex)).toMatchObject([{ inputTokens: 1000, responseCount: 1 }]);
  const devices = await (await send("GET", "/api/v1/me/devices", undefined, { Cookie: sam })).json();
  expect(devices).toMatchObject([{ id: samDevice.deviceId }]);
  expect(JSON.stringify(devices)).not.toContain("oken");
  expect((await send("GET", "/api/v1/me/usage")).status).toBe(401);
  expect((await send("GET", "/api/v1/me/devices", undefined, { Authorization: `Bearer ${samDevice.deviceToken}` })).status).toBe(401);
});

test("deleting a user removes their usage", async () => {
  const { deviceToken } = await linkDevice(await signIn("sam"));
  await upload(deviceToken, [bucket]);
  database.delete(user).run();
  expect(stored()).toHaveLength(0);
});

test("password sign-in is off unless the development script enables it", async () => {
  const body = { email: "mallory@example.com", password: "long-password", name: "Mallory" };
  expect((await send("POST", "/api/auth/sign-up/email", body)).ok).toBe(false);
  expect(database.select().from(user).all()).toHaveLength(0);
});

test("outdated collectors are told so, even when the rest of their upload looks different", async () => {
  const { deviceToken } = await linkDevice(await signIn("sam"));
  const headers = { Authorization: `Bearer ${deviceToken}` };
  for (const old of [{ schemaVersion: 0, collectorVersion: "0.1.0", rows: [] }, { schemaVersion: 1, collectorVersion: "0.0.9", buckets: [bucket] }]) {
    const response = await send("POST", "/api/v1/usage", old, headers);
    expect(response.status).toBe(426);
    expect(await response.json()).toEqual({ error: "collector_outdated" });
  }
  expect(stored()).toHaveLength(0);
});
