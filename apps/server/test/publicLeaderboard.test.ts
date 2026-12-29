import { execFileSync } from "node:child_process";
import { join } from "node:path";
import type { DeviceSummary, PublicLeaderboard, PublicProfile } from "@gumball/shared";
import { beforeEach, expect, test, vi } from "vitest";
import { publicDailyUsage, publicDevices, publicProfiles, usageBuckets, user } from "../src/db/schema.js";
import { forgetPublicUsage, refreshPublicUsage } from "../src/publicUsage.js";
import { database, linkDevice, send, signIn } from "./helpers.js";

const NOW = Date.parse("2026-12-16T12:30:00Z"); // A Wednesday
const MILLION = 1_000_000;

// Only the date is replaced, so that sign-in and its timers keep working.
beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: NOW }));

/** A million input tokens on Opus 5.6 cost $4. */
const bucket = (hour: string, changes: Record<string, unknown> = {}) => ({
  hour: `${hour}:00:00Z`, sessionId: "secret-session", model: "claude-opus-5-6", entrypoint: "cli", speed: "standard",
  inputTokens: MILLION, outputTokens: 0, thinkingTokens: 0, cacheReadTokens: 0, cacheWrite5mTokens: 0,
  cacheWrite1hTokens: 0, responseCount: 1, webSearchCount: 0, webFetchCount: 0, ...changes,
});

async function upload(token: string, buckets: unknown[], parserVersion = 1) {
  const body = { schemaVersion: 1, collectorVersion: "0.0.1", parserVersion, buckets };
  expect((await send("POST", "/api/v1/usage", body, { Authorization: `Bearer ${token}` })).status).toBe(200);
  // As if a minute had passed.
  forgetPublicUsage();
}

const PROFILE = "/api/v1/me/public-profile";
const save = (cookie: string, handle: string, devices: { id: string; start: string }[]) =>
  send("PUT", PROFILE, { handle, devices }, { Cookie: cookie });

async function see(query = "", cookie?: string): Promise<PublicLeaderboard> {
  const response = await send("GET", `/api/v1/public/leaderboard${query}`, undefined, cookie ? { Cookie: cookie } : {});
  expect(response.status).toBe(200);
  return (await response.json()) as PublicLeaderboard;
}

const myProfile = async (cookie: string) =>
  (await (await send("GET", PROFILE, undefined, { Cookie: cookie })).json()) as PublicProfile | null;

/** Signs in, links a device, uploads and joins with the last 30 days. */
async function joinBoard(name: string, handle: string, buckets: unknown[] = [bucket("2026-12-16T10")]) {
  const cookie = await signIn(name);
  const { deviceId, deviceToken } = await linkDevice(cookie);
  await upload(deviceToken, buckets);
  expect((await save(cookie, handle, [{ id: deviceId, start: "30days" }])).status).toBe(204);
  return { cookie, deviceId, deviceToken };
}

const summaries = () =>
  database.select().from(publicDailyUsage).orderBy(publicDailyUsage.userId, publicDailyUsage.day, publicDailyUsage.model, publicDailyUsage.speed).all();

/** The summaries kept along the way must match counting everything again. */
function expectSummariesToBeRight() {
  const kept = summaries();
  for (const { id } of database.select({ id: user.id }).from(user).all()) refreshPublicUsage(database, id);
  expect(kept).toEqual(summaries());
}

function moderate(...options: string[]): string {
  return execFileSync("node", ["--import", "tsx", "src/moderate.ts", ...options], {
    cwd: join(import.meta.dirname, ".."),
    env: { ...process.env, DATABASE_PATH: database.$client.name },
    encoding: "utf8",
    stdio: "pipe",
  });
}

test("the public sees a handle and totals, and nothing else", async () => {
  await joinBoard("alex", "Night-Owl");
  const anonymous = await see();
  expect(anonymous).toEqual({
    rows: [{ rank: 1, handle: "night-owl", cost: 4, hasUnpricedUsage: false, tokens: MILLION, activeDays: 1, isMe: false }],
    page: 1, pageCount: 1, me: null,
  });
  expect(Object.keys(anonymous.rows[0]!).sort()).toEqual(["activeDays", "cost", "handle", "hasUnpricedUsage", "isMe", "rank", "tokens"]);
  const { id } = database.select().from(user).get()!;
  const text = JSON.stringify(anonymous);
  for (const secret of [id, "alex", "example.com", "opus", "secret-session", "work laptop"]) expect(text).not.toContain(secret);
});

test("only people who join appear, whatever they share with groups", async () => {
  const sam = await signIn("sam");
  const response = await send("POST", "/api/v1/orgs", { name: "Acme" }, { Cookie: sam });
  const { id: orgId } = (await response.json()) as { id: string };
  const { deviceToken } = await linkDevice(sam, [{ orgId, includeHistory: true }]);
  await upload(deviceToken, [bucket("2026-12-16T10")]);
  expect((await see()).rows).toEqual([]);
  expect(await myProfile(sam)).toBeNull();
  expect(summaries()).toEqual([]);
});

test("choices need a sign-in from this site, and only cover one's own devices", async () => {
  const alex = await joinBoard("alex", "alex-1");
  const sam = await signIn("sam");
  for (const method of ["GET", "PUT", "DELETE"]) {
    expect((await send(method, PROFILE, method === "PUT" ? { handle: "someone", devices: [] } : undefined)).status).toBe(401);
  }
  const forged = await send("DELETE", PROFILE, undefined, { Cookie: alex.cookie, Origin: "https://evil.example" });
  expect(forged.status).toBe(403);
  expect((await save(sam, "sam-1", [{ id: alex.deviceId, start: "30days" }])).status).toBe(404);
  expect((await save(sam, "sam-1", [{ id: alex.deviceId, start: "unchanged" }])).status).toBe(404);
  expect(await myProfile(sam)).toBeNull();
  expect((await see()).rows).toHaveLength(1);
});

test("handles are unique in any case, and some are not available", async () => {
  await joinBoard("alex", "night-owl");
  const sam = await signIn("sam");
  for (const [handle, expected] of [
    ["NIGHT-OWL", 409], ["Admin", 409], ["ab", 400], ["-owl", 400], ["night owl", 400], ["nächt", 400],
    ["a".repeat(21), 400], ["night_owl", 204],
  ] as const) {
    expect([handle, (await save(sam, handle, [])).status]).toEqual([handle, expected]);
  }
});

test("usage counts from the first full hour after joining, or from 30 days earlier", async () => {
  const { cookie, deviceId, deviceToken } = await joinBoard("alex", "alex-1", [
    bucket("2026-11-10T10"), bucket("2026-12-01T10"), bucket("2026-12-16T12"),
  ]);
  expect((await see("?period=all")).rows[0]).toMatchObject({ tokens: 2 * MILLION, activeDays: 2 });

  // Starting now leaves out the hour that has already begun.
  expect((await save(cookie, "alex-1", [{ id: deviceId, start: "now" }])).status).toBe(204);
  expect((await see("?period=all")).rows).toEqual([]);
  vi.setSystemTime(NOW + 3_600_000);
  await upload(deviceToken, [bucket("2026-12-16T13")]);
  expect((await see("?period=all")).rows[0]).toMatchObject({ tokens: MILLION });

  // Renaming keeps the start.
  const before = (await myProfile(cookie))!.devices;
  expect((await save(cookie, "alex-2", [{ id: deviceId, start: "unchanged" }])).status).toBe(204);
  expect(await myProfile(cookie)).toEqual({ handle: "alex-2", isJoined: true, isHidden: false, devices: before });
  expect((await see("?period=all")).rows[0]).toMatchObject({ handle: "alex-2", tokens: MILLION });
});

test("periods follow UTC", async () => {
  await joinBoard("alex", "alex-1", [
    bucket("2026-12-16T00"), bucket("2026-12-15T23"), bucket("2026-12-14T00"), bucket("2026-12-13T23"),
    bucket("2026-12-01T00"), bucket("2026-11-30T23"),
  ]);
  const tokens = async (period: string) => (await see(`?period=${period}`)).rows[0]!.tokens / MILLION;
  expect([await tokens("today"), await tokens("week"), await tokens("month"), await tokens("all")]).toEqual([1, 3, 5, 6]);
  expect((await send("GET", "/api/v1/public/leaderboard?period=30days")).status).toBe(400);
  expect((await send("GET", "/api/v1/public/leaderboard?page=0")).status).toBe(400);
});

test("cost decides the order, then tokens, and unknown prices are not shown as zero", async () => {
  await joinBoard("alex", "cheap", [bucket("2026-12-16T10", { model: "claude-haiku-4-5", inputTokens: 2 * MILLION })]);
  await joinBoard("sam", "costly");
  await joinBoard("riley", "unknown-small", [bucket("2026-12-16T10", { model: "mystery" })]);
  await joinBoard("dev", "unknown-big", [bucket("2026-12-16T10", { model: "mystery", inputTokens: 2 * MILLION })]);
  expect((await see()).rows.map(({ rank, handle, cost }) => [rank, handle, cost])).toEqual([
    [1, "costly", 4], [2, "cheap", 2], [3, "unknown-big", null], [4, "unknown-small", null],
  ]);
});

test("the server pages, and people see their own rank from any page", async () => {
  const { cookie } = await joinBoard("alex", "last-one", [bucket("2026-12-16T10", { inputTokens: 1 })]);
  const people = Array.from({ length: 60 }, (_, index) => `p${String(index).padStart(2, "0")}`);
  const now = new Date();
  for (const id of people) {
    database.insert(user).values({ id, name: id, email: `${id}@example.com`, emailVerified: true, createdAt: now, updatedAt: now }).run();
    database.insert(publicProfiles).values({ userId: id, handle: `person-${id}`, joinedAt: now }).run();
    database.insert(publicDailyUsage).values({
      userId: id, day: "2026-12-16", model: "claude-opus-5-6", speed: "standard", inputTokens: MILLION, outputTokens: 0,
      cacheReadTokens: 0, cacheWrite5mTokens: 0, cacheWrite1hTokens: 0, webSearchCount: 0, responseCount: 1,
    }).run();
  }
  const first = await see("", cookie);
  expect([first.rows.length, first.page, first.pageCount]).toEqual([50, 1, 2]);
  expect(first.rows.every(({ rank, isMe }) => rank === 1 && !isMe)).toBe(true);
  expect(first.me).toMatchObject({ rank: 61, handle: "last-one", isMe: true });
  const second = await see("?page=2", cookie);
  expect(second.rows).toHaveLength(11);
  expect(second.rows.at(-1)).toEqual(first.me);
  // Beyond the end is the last page.
  expect((await see("?page=99")).page).toBe(2);
});

test("leaving, dropping or deleting a device, and deleting the account take effect at once", async () => {
  const { cookie, deviceId, deviceToken } = await joinBoard("alex", "alex-1");
  const second = await linkDevice(cookie);
  await upload(second.deviceToken, [bucket("2026-12-16T09", { sessionId: "other" })]);
  // A device linked later does not count until chosen.
  expect((await see()).rows[0]!.tokens).toBe(MILLION);
  await save(cookie, "alex-1", [{ id: deviceId, start: "unchanged" }, { id: second.deviceId, start: "30days" }]);
  expect((await see()).rows[0]!.tokens).toBe(2 * MILLION);

  await save(cookie, "alex-1", [{ id: second.deviceId, start: "unchanged" }]);
  expect((await see()).rows[0]!.tokens).toBe(MILLION);
  expect((await send("DELETE", `/api/v1/devices/${second.deviceId}/usage`, undefined, { Cookie: cookie })).status).toBe(204);
  expect((await see()).rows).toEqual([]);

  await save(cookie, "alex-1", [{ id: deviceId, start: "30days" }]);
  expect((await see()).rows).toHaveLength(1);
  expect((await send("DELETE", PROFILE, undefined, { Cookie: cookie })).status).toBe(204);
  expect((await see()).rows).toEqual([]);
  expect(await myProfile(cookie)).toBeNull();
  await upload(deviceToken, [bucket("2026-12-16T11")]);
  expect(summaries()).toEqual([]);

  await save(cookie, "alex-1", [{ id: deviceId, start: "30days" }]);
  expect((await send("DELETE", "/api/v1/me", { email: "alex@example.com" }, { Cookie: cookie })).status).toBe(204);
  for (const table of [publicProfiles, publicDevices, publicDailyUsage]) {
    expect(database.select().from(table).all()).toEqual([]);
  }
});

test("an unlinked device keeps counting, but cannot be added again", async () => {
  const { cookie, deviceId } = await joinBoard("alex", "alex-1");
  await send("DELETE", `/api/v1/devices/${deviceId}`, undefined, { Cookie: cookie });
  expect((await see()).rows).toHaveLength(1);
  expect((await save(cookie, "alex-2", [{ id: deviceId, start: "unchanged" }])).status).toBe(204);
  expect((await save(cookie, "alex-2", [{ id: deviceId, start: "30days" }])).status).toBe(404);
});

test("a cost says when it leaves out usage without a known price", async () => {
  await joinBoard("alex", "alex-1", [bucket("2026-12-15T10"), bucket("2026-12-15T10", { model: "claude-next" })]);
  await joinBoard("sam", "sam-1", [bucket("2026-12-15T10", { model: "claude-next" })]);
  expect((await see("?period=all")).rows).toMatchObject([
    { handle: "alex-1", cost: 4, hasUnpricedUsage: true, tokens: 2 * MILLION },
    { handle: "sam-1", cost: null, hasUnpricedUsage: true, tokens: MILLION },
  ]);
});

test("summaries equal a full recount after every kind of change", async () => {
  const { cookie, deviceId, deviceToken } = await joinBoard("alex", "alex-1", [
    bucket("2026-12-14T10"), bucket("2026-12-15T10"), bucket("2026-12-15T11", { model: "claude-sonnet-5-6" }),
    bucket("2026-12-15T10", { speed: "fast", sessionId: "b", webSearchCount: 3 }),
  ]);
  expect(summaries()).toHaveLength(4);
  expectSummariesToBeRight();

  // The same totals again, larger ones, and a mix of days.
  await upload(deviceToken, [bucket("2026-12-15T10"), bucket("2026-12-14T10", { inputTokens: 2 * MILLION }), bucket("2026-12-16T00")]);
  expect((await see("?period=all")).rows[0]!.tokens).toBe(6 * MILLION);
  expectSummariesToBeRight();

  // A newer parser corrects a count downwards.
  await upload(deviceToken, [bucket("2026-12-14T10", { inputTokens: 5 })], 2);
  expect((await see("?period=all")).rows[0]!.tokens).toBe(4 * MILLION + 5);
  expectSummariesToBeRight();

  // The same usage now comes from a device that does not count.
  const second = await linkDevice(cookie);
  await upload(second.deviceToken, [bucket("2026-12-15T10")]);
  expect((await see("?period=all")).rows[0]!.tokens).toBe(3 * MILLION + 5);
  expectSummariesToBeRight();

  await save(cookie, "alex-1", [{ id: deviceId, start: "unchanged" }, { id: second.deviceId, start: "30days" }]);
  expectSummariesToBeRight();
  await send("DELETE", `/api/v1/devices/${deviceId}/usage`, undefined, { Cookie: cookie });
  expect(summaries()).toHaveLength(1);
  expectSummariesToBeRight();
});

test("hours that cannot be right do not count, until they are corrected", async () => {
  const impossible = bucket("2026-12-16T10", { inputTokens: 900 * MILLION });
  const { deviceToken } = await joinBoard("alex", "alex-1", [impossible, bucket("2026-12-16T09")]);
  expect((await see()).rows[0]!.tokens).toBe(MILLION);
  expectSummariesToBeRight();
  await upload(deviceToken, [bucket("2026-12-16T10")], 2);
  expect((await see()).rows[0]!.tokens).toBe(2 * MILLION);
  expect(database.select().from(usageBuckets).all()).toHaveLength(2);
});

test("a hidden person stays hidden after renaming, leaving and joining again", async () => {
  const { cookie, deviceId } = await joinBoard("alex", "alex-1");
  const sam = await joinBoard("sam", "sam-1");
  expect(moderate("hide", "Alex-1")).toContain("is hidden");
  const isGone = async () => {
    const board = await see("", cookie);
    expect(board.rows.map(({ rank, handle }) => [rank, handle])).toEqual([[1, "sam-1"]]);
    expect(board.me).toBeNull();
  };
  await isGone();
  expect(await myProfile(cookie)).toMatchObject({ isHidden: true, isJoined: true });

  await save(cookie, "alex-2", [{ id: deviceId, start: "unchanged" }]);
  await isGone();
  await send("DELETE", PROFILE, undefined, { Cookie: cookie });
  expect(await myProfile(cookie)).toEqual({ handle: "alex-2", isHidden: true, isJoined: false, devices: [] });
  expect(moderate("list")).toMatch(/^alex-2 {2}hidden since .*, has left\nsam-1 {2}visible\n$/);
  await save(cookie, "alex-3", [{ id: deviceId, start: "30days" }]);
  await isGone();

  moderate("unhide", "alex-3");
  expect((await see("", sam.cookie)).rows).toHaveLength(2);
  expect(() => moderate("hide", "nobody")).toThrow(/Nobody has the handle nobody/);
  expect(() => moderate("hide")).toThrow(/Usage/);
  // Every moderation command starts its own process, which is slow on a busy machine.
}, 30_000);

test("sums are up to a minute old, but who is listed is always current", async () => {
  const { cookie, deviceId, deviceToken } = await joinBoard("alex", "alex-1");
  await see();
  const body = { schemaVersion: 1, collectorVersion: "0.0.1", parserVersion: 1, buckets: [bucket("2026-12-16T11")] };
  await send("POST", "/api/v1/usage", body, { Authorization: `Bearer ${deviceToken}` });
  expect((await see()).rows[0]!.tokens).toBe(MILLION);
  vi.setSystemTime(NOW + 61_000);
  expect((await see()).rows[0]!.tokens).toBe(2 * MILLION);
  await save(cookie, "alex-2", [{ id: deviceId, start: "unchanged" }]);
  expect((await see()).rows[0]!.handle).toBe("alex-2");
  moderate("hide", "alex-2");
  expect((await see()).rows).toEqual([]);
});

test("the account export includes the public choices", async () => {
  const { cookie, deviceId } = await joinBoard("alex", "alex-1");
  const load = async () =>
    (await (await send("GET", "/api/v1/me/export", undefined, { Cookie: cookie })).json()) as { publicLeaderboard: unknown };
  expect((await load()).publicLeaderboard).toMatchObject({ handle: "alex-1", hiddenAt: null, devices: [{ deviceId }] });
  await send("DELETE", PROFILE, undefined, { Cookie: cookie });
  expect((await load()).publicLeaderboard).toBeNull();
  const devices = (await (await send("GET", "/api/v1/me/devices", undefined, { Cookie: cookie })).json()) as DeviceSummary[];
  expect(devices).toHaveLength(1);
});
