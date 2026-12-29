import type { UploadResult, UsageBucket } from "@gumball/shared";
import { expect, test } from "vitest";
import { devices, orgMembers, orgs, usageBuckets, user } from "../src/db/schema.js";
import { clientAddress, RateLimiter } from "../src/rateLimit.js";
import { storeUsage } from "../src/usage.js";
import { database, decide, linkDevice, poll, send, signIn, startApp, startLogin, status } from "./helpers.js";

const bucket: UsageBucket = {
  hour: "2026-12-01T10:00:00Z", sessionId: "session-a", model: "claude-opus-5-6", entrypoint: "cli", speed: "standard",
  inputTokens: 10, outputTokens: 20, thinkingTokens: 5, cacheReadTokens: 30, cacheWrite5mTokens: 40,
  cacheWrite1hTokens: 50, responseCount: 1, webSearchCount: 0, webFetchCount: 0,
};
const upload = (buckets: UsageBucket[], token: string) =>
  send(
    "POST", "/api/v1/usage",
    { schemaVersion: 1, collectorVersion: "0.1.0", parserVersion: 1, buckets },
    { Authorization: `Bearer ${token}` },
  );
const from = (address: string) => ({ "X-Forwarded-For": address });
const two = { requests: 2, seconds: 60 };

test("allows a number of requests per window, then says how long to wait", () => {
  const limiter = new RateLimiter(two);
  expect([0, 1000, 2000].map((now) => limiter.count("a", now))).toEqual([0, 0, 58]);
  expect(limiter.count("b", 2000)).toBe(0);
  expect(limiter.count("a", 60_000)).toBe(0);
  // The clock was set back by a day.
  expect(limiter.count("a", -86_400_000)).toBe(0);
});

test("never remembers more than its maximum", () => {
  const limiter = new RateLimiter(two, 3);
  for (let index = 0; index < 100; index += 1) limiter.count(`key-${index}`, index);
  expect(limiter.size).toBe(3);
  limiter.count("late", 1_000_000);
  expect(limiter.size).toBe(1);
});

test.each([
  ["203.0.113.7", "203.0.113.7"],
  ["1.1.1.1, 203.0.113.7", "203.0.113.7"],
  ["2001:db8:1:2:3:4:5:6", "2001:db8:1:2"],
  ["2001:db8::9", "2001:db8:0:0"],
  ["::ffff:203.0.113.7", "203.0.113.7"],
  ["not an address", "unknown"],
  [undefined, "unknown"],
])("counts %s as %s", (header, expected) => {
  expect(clientAddress(header)).toBe(expected);
});

test("requests without a valid token or session count for their address only", async () => {
  startApp({ address: two });
  const headers = { Authorization: "Bearer tcd_made-up", ...from("203.0.113.7") };
  expect((await send("POST", "/api/v1/usage", {}, headers)).status).toBe(401);
  expect((await send("GET", "/api/v1/me", undefined, from("203.0.113.7"))).status).toBe(401);
  const refused = await send("POST", "/api/v1/usage", {}, headers);
  expect(refused.status).toBe(429);
  expect(await refused.json()).toEqual({ error: "rate_limited" });
  expect(Number(refused.headers.get("Retry-After"))).toBeGreaterThan(0);
  expect(refused.headers.get("Cache-Control")).toBe("no-store");
  expect((await send("GET", "/api/v1/me", undefined, from("203.0.113.8"))).status).toBe(401);
});

test("someone guessing invites is stopped even when they change address", async () => {
  startApp({ guessByPerson: two });
  const guess = (cookie: string, address: string) =>
    send("POST", "/api/v1/invites/preview", { token: "guess" }, { Cookie: cookie, ...from(address) });
  const sam = await signIn("sam");
  expect((await guess(sam, "203.0.113.1")).status).toBe(404);
  expect((await guess(sam, "203.0.113.2")).status).toBe(404);
  expect((await guess(sam, "203.0.113.3")).status).toBe(429);
  expect((await guess(await signIn("alex"), "203.0.113.3")).status).toBe(404);
});

test("invites, logins and public pages each have a limit by address", async () => {
  startApp({ inviteByAddress: two, loginByAddress: two, publicByAddress: two });
  for (const [method, path] of [
    ["POST", "/invites/accept"], ["POST", "/device/token"], ["GET", "/public/leaderboard"],
  ] as const) {
    const answers = [];
    for (let attempt = 0; attempt < 3; attempt += 1) answers.push((await send(method, `/api/v1${path}`)).status);
    expect(answers.map((answer) => answer === 429), path).toEqual([false, false, true]);
  }
});

test("uploads are limited per device, and other people's are not affected", async () => {
  startApp({ uploadByDevice: two });
  const sam = await linkDevice(await signIn("sam"));
  const alex = await linkDevice(await signIn("alex"));
  for (const expected of [200, 200, 429]) expect((await upload([bucket], sam.deviceToken)).status).toBe(expected);
  expect((await upload([bucket], alex.deviceToken)).status).toBe(200);
  expect((await status(sam.deviceToken)).status).toBe(200);
});

test("creating groups has its own limit, and each request counts once", async () => {
  startApp({ newGroupByPerson: two });
  const Cookie = await signIn("sam");
  for (const expected of [201, 201, 429]) {
    expect((await send("POST", "/api/v1/orgs", { name: "Acme" }, { Cookie })).status).toBe(expected);
  }
  expect((await send("GET", "/api/v1/me", undefined, { Cookie })).status).toBe(200);
});

test("an office linking its computers and a large first upload stay within the limits", async () => {
  const { deviceToken } = await linkDevice(await signIn("sam"));
  const pending = await startLogin();
  // 40 people waiting for a minute, all behind one address.
  for (let attempt = 0; attempt < 40 * 12; attempt += 1) expect((await poll(pending.device_code)).status).toBe(400);
  for (let part = 0; part < 200; part += 1) expect((await upload([bucket], deviceToken)).status).toBe(200);
});

test("refuses impossible totals but keeps the rest of the upload", async () => {
  const { deviceToken } = await linkDevice(await signIn("sam"));
  const response = await upload(
    [
      { ...bucket, inputTokens: 11_000_000 },
      bucket,
      { ...bucket, sessionId: "b", outputTokens: 1_500_000 },
      { ...bucket, sessionId: "c", responseCount: 0 },
      { ...bucket, sessionId: "d", webSearchCount: 101 },
      { ...bucket, sessionId: "e", responseCount: 200_000 },
      // A whole hour of many agents sharing a session.
      { ...bucket, sessionId: "f", responseCount: 10_000, outputTokens: 10_000_000, cacheReadTokens: 5_000_000_000 },
    ],
    deviceToken,
  );
  const tooMuch = (index: number) => ({ index, reason: "too_much_per_response" });
  expect(await response.json()).toEqual({
    accepted: 2,
    rejected: [tooMuch(0), tooMuch(2), tooMuch(3), tooMuch(4), { index: 5, reason: "too_much_per_hour" }],
  } satisfies UploadResult);
});

test("a full account can still update what it has", async () => {
  const cookie = await signIn("sam");
  await linkDevice(cookie);
  const device = database.select().from(devices).get()!;
  const store = (buckets: UsageBucket[]) =>
    storeUsage(database, device, { schemaVersion: 1, collectorVersion: "0.1.0", parserVersion: 1, buckets }, 2);
  const [first, second, third] = ["a", "b", "c"].map((sessionId) => ({ ...bucket, sessionId })) as [UsageBucket, UsageBucket, UsageBucket];
  expect(store([first, second, third]).rejected).toEqual([{ index: 2, reason: "account_full" }]);
  expect(store([third, { ...first, outputTokens: 99 }]).rejected).toEqual([{ index: 0, reason: "account_full" }]);
  const stored = database.select().from(usageBuckets).all();
  expect(stored.map(({ outputTokens }) => outputTokens).sort()).toEqual([20, 99]);
});

test("one person can own 20 groups and be a member of more", async () => {
  const Cookie = await signIn("sam");
  const { id } = database.select().from(user).get()!;
  for (let index = 0; index < 20; index += 1) {
    database.insert(orgs).values({ id: `org-${index}`, name: "Acme", createdAt: new Date() }).run();
    database.insert(orgMembers).values({ orgId: `org-${index}`, userId: id, role: index ? "owner" : "member", joinedAt: new Date() }).run();
  }
  const create = () => send("POST", "/api/v1/orgs", { name: "Acme" }, { Cookie });
  expect((await create()).status).toBe(201);
  const refused = await create();
  expect([refused.status, await refused.json()]).toEqual([409, { error: "too_many_groups" }]);
});

test("an account holds 100 devices, not counting unlinked ones without usage", async () => {
  const cookie = await signIn("sam");
  const login = await startLogin();
  const { id: userId } = database.select().from(user).get()!;
  const add = (id: string, revokedAt: Date | null) =>
    database.insert(devices).values({ id, userId, name: id, tokenHash: id, createdAt: new Date(), revokedAt }).run();
  for (let index = 0; index < 99; index += 1) add(`linked-${index}`, null);
  for (let index = 0; index < 5; index += 1) add(`unlinked-${index}`, new Date());
  await linkDevice(cookie);
  expect(database.select().from(devices).all()).toHaveLength(100);
  const refused = await decide(login.user_code, cookie, "approve");
  expect([refused.status, await refused.json()]).toEqual([409, { error: "too_many_devices" }]);
});
