import { existsSync, utimesSync, writeFileSync } from "node:fs";
import type { DeviceSummary, OrgDetails } from "@tokencount/shared";
import { eq } from "drizzle-orm";
import { expect, test, vi } from "vitest";
import { cleanUp } from "../src/cleanUp.js";
import { openDatabase } from "../src/db/database.js";
import { devices, invites, orgs, session, usageBuckets, user } from "../src/db/schema.js";
import { database, linkDevice, send, signIn, startLogin, status } from "./helpers.js";

const bucket = {
  hour: "2026-12-01T10:00:00Z", sessionId: "session-a", model: "claude-opus-5-6", entrypoint: "cli", speed: "standard",
  inputTokens: 1, outputTokens: 2, thinkingTokens: 0, cacheReadTokens: 3, cacheWrite5mTokens: 4, cacheWrite1hTokens: 5,
  responseCount: 1, webSearchCount: 0, webFetchCount: 0,
};
const upload = (token: string, sessionId = "session-a") =>
  send(
    "POST", "/api/v1/usage",
    { schemaVersion: 1, collectorVersion: "0.1.0", parserVersion: 1, buckets: [{ ...bucket, sessionId }] },
    { Authorization: `Bearer ${token}` },
  );

async function call<T>(cookie: string, method: string, path: string, body?: unknown): Promise<T> {
  const response = await send(method, `/api/v1${path}`, body, { Cookie: cookie });
  expect(response.status).toBeLessThan(300);
  return (response.status === 204 ? undefined : await response.json()) as T;
}

/** Sam owns Acme, which has nested subgroups, and Alex is a member. */
async function setUp() {
  const sam = await signIn("sam");
  const alex = await signIn("alex");
  const { id: orgId } = await call<{ id: string }>(sam, "POST", "/orgs", { name: "Acme" });
  const root = (await call<OrgDetails>(sam, "GET", `/orgs/${orgId}`)).groups[0]!.id;
  const { id: parentId } = await call<{ id: string }>(sam, "POST", `/orgs/${orgId}/groups`, { name: "Engineering", parentId: root });
  const { id: groupId } = await call<{ id: string }>(sam, "POST", `/orgs/${orgId}/groups`, { name: "Vision", parentId });
  const { token } = await call<{ token: string }>(sam, "POST", `/orgs/${orgId}/invites`, { groupId });
  await call(alex, "POST", "/invites/accept", { token });
  return { sam, alex, orgId };
}

test("an export holds everything about the person and nothing about others", async () => {
  const { sam, alex, orgId } = await setUp();
  await upload((await linkDevice(sam)).deviceToken, "sams-session");
  await upload((await linkDevice(alex, [{ orgId, includeHistory: true }])).deviceToken, "alexs-session");
  const response = await send("GET", "/api/v1/me/export", undefined, { Cookie: alex });
  expect(response.headers.get("Content-Disposition")).toContain("attachment");
  const text = await response.text();
  expect(JSON.parse(text)).toMatchObject({
    account: { name: "alex", email: "alex@example.com" },
    groups: [{ name: "Acme", role: "member", subgroups: [{ name: "Vision", role: "member" }] }],
    devices: [{ name: "work laptop", sharedWith: [{ orgId }] }],
    usage: [{ sessionId: "alexs-session", outputTokens: 2, hour: "2026-12-01T10:00:00.000Z" }],
  });
  expect(text).not.toContain("sam");
  expect(text).not.toMatch(/token_?hash/i);
});

test("deleting an account erases it, but never leaves a group without an owner", async () => {
  const { sam, alex, orgId } = await setUp();
  const linked = await linkDevice(sam);
  await upload(linked.deviceToken);
  const remove = (cookie: string, email: string) => send("DELETE", "/api/v1/me", { email }, { Cookie: cookie });

  expect((await remove(sam, "alex@example.com")).status).toBe(400);
  const refused = await remove(sam, "sam@example.com");
  expect([refused.status, await refused.json()]).toEqual([409, { error: "last_owner" }]);
  expect(database.select().from(usageBuckets).all()).toHaveLength(1);

  expect((await remove(alex, "alex@example.com")).status).toBe(204);
  expect(await call<unknown[]>(sam, "GET", `/orgs/${orgId}/members`)).toHaveLength(1);
  // Sam is now the only one left, so the group goes too, with its nested subgroups.
  expect((await remove(sam, "SAM@example.com")).status).toBe(204);
  for (const table of [user, session, devices, usageBuckets, orgs, invites]) {
    expect(database.select().from(table).all()).toEqual([]);
  }
  expect((await status(linked.deviceToken)).status).toBe(401);
  expect((await send("GET", "/api/v1/me", undefined, { Cookie: sam })).status).toBe(401);
});

test("an unlinked device stays listed until its usage is deleted", async () => {
  const alex = await signIn("alex");
  const other = await signIn("sam");
  const kept = await linkDevice(alex);
  const { deviceId, deviceToken } = await linkDevice(alex);
  await upload(kept.deviceToken, "kept");
  await upload(deviceToken, "removed");
  await call(alex, "DELETE", `/devices/${deviceId}`);
  expect(await call<DeviceSummary[]>(alex, "GET", "/me/devices")).toHaveLength(2);
  expect((await send("DELETE", `/api/v1/devices/${deviceId}/usage`, undefined, { Cookie: other })).status).toBe(404);
  await call(alex, "DELETE", `/devices/${deviceId}/usage`);
  expect(await call<DeviceSummary[]>(alex, "GET", "/me/devices")).toMatchObject([{ id: kept.deviceId }]);
  expect(database.select().from(usageBuckets).all()).toMatchObject([{ sessionId: "kept" }]);
});

test("the daily clean-up removes only what has expired", async () => {
  const { sam } = await setUp();
  await startLogin();
  cleanUp(database);
  expect(database.select().from(invites).all()).toHaveLength(1);
  expect(database.select().from(session).all()).toHaveLength(2);

  const [fresh, old] = [3, 2].map((number) => `${database.$client.name}-before-migration-${number}`) as [string, string];
  for (const path of [fresh, old]) writeFileSync(path, "");
  utimesSync(old, new Date(0), new Date(0));
  cleanUp(database);
  expect([existsSync(fresh), existsSync(old), existsSync(database.$client.name)]).toEqual([true, false, true]);

  vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 90 * 86_400_000 });
  cleanUp(database);
  expect(database.select().from(invites).all()).toEqual([]);
  expect(database.select().from(session).all()).toEqual([]);
  expect(database.select().from(user).where(eq(user.name, "sam")).all()).toHaveLength(1);
  expect((await send("GET", "/api/v1/me", undefined, { Cookie: sam })).status).toBe(401);
});

test("a copy is saved before an existing database is migrated", () => {
  const path = database.$client.name;
  const snapshots = () => [0, 1, 2, 3, 4, 5].filter((count) => existsSync(`${path}-before-migration-${count}`));
  expect(snapshots()).toEqual([]);
  // Undo the last migration, so this looks like a database from the version before it.
  database.$client.exec(`
    DELETE FROM __drizzle_migrations WHERE created_at = (SELECT max(created_at) FROM __drizzle_migrations);
    ALTER TABLE orgs DROP COLUMN timezone;
    ALTER TABLE orgs DROP COLUMN shows_individuals;
    ALTER TABLE org_members DROP COLUMN nickname;
  `);
  openDatabase(path).$client.close();
  expect(snapshots()).toEqual([3]);
  openDatabase(path).$client.close();
  expect(snapshots()).toEqual([3]);
});
