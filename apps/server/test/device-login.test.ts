import { expect, test, vi } from "vitest";
import { COLLECTOR_CLIENT_ID } from "../src/auth.js";
import { deviceCode, devices, session, user } from "../src/db/schema.js";
import { database, decide, linkDevice, poll, send, signIn, startLogin, status } from "./helpers.js";

test("approved login gives the collector a working device token", async () => {
  const cookie = await signIn("sam");
  const sessionsBefore = database.select().from(session).all();
  expect(sessionsBefore).toHaveLength(1);

  const linked = await linkDevice(cookie);
  expect(Object.keys(linked).sort()).toEqual(["accountEmail", "deviceId", "deviceToken"]);

  const response = await status(linked.deviceToken);
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({ deviceId: linked.deviceId, deviceName: "work laptop" });

  // The temporary session is gone, the browser's is not, and the token is stored only as a hash.
  expect(database.select().from(session).all()).toEqual(sessionsBefore);
  const [stored] = database.select().from(devices).all();
  expect(JSON.stringify(stored)).not.toContain(linked.deviceToken);
  expect(stored?.userId).toBe(sessionsBefore[0]?.userId);
});

test("polling before approval waits, and polling too fast is slowed down", async () => {
  const cookie = await signIn("sam");
  const login = await startLogin();
  expect(await (await poll(login.device_code)).json()).toEqual({ error: "authorization_pending" });
  expect(await (await poll(login.device_code)).json()).toEqual({ error: "slow_down" });
  await decide(login.user_code, cookie, "approve");
  vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 6_000 });
  expect((await poll(login.device_code)).status).toBe(200);
});

test("denied and expired logins create no device", async () => {
  const cookie = await signIn("sam");
  const denied = await startLogin();
  await decide(denied.user_code, cookie, "deny");
  expect(await (await poll(denied.device_code)).json()).toEqual({ error: "access_denied" });

  const expired = await startLogin();
  await decide(expired.user_code, cookie, "approve");
  vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 11 * 60_000 });
  expect(await (await poll(expired.device_code)).json()).toEqual({ error: "expired_token" });
  expect(database.select().from(devices).all()).toHaveLength(0);
});

test("a device code can be redeemed only once, even concurrently", async () => {
  const cookie = await signIn("sam");
  const login = await startLogin();
  await decide(login.user_code, cookie, "approve");
  const responses = await Promise.all([1, 2, 3, 4, 5].map(() => poll(login.device_code)));
  expect(responses.filter((response) => response.status === 200)).toHaveLength(1);
  expect((await poll(login.device_code)).status).toBe(400);
  expect(database.select().from(devices).all()).toHaveLength(1);
  expect(database.select().from(session).all()).toHaveLength(1);
});

test("a device token cannot act as a signed-in user", async () => {
  const linked = await linkDevice(await signIn("sam"));
  const headers = { Authorization: `Bearer ${linked.deviceToken}` };
  expect(await (await send("GET", "/api/auth/get-session", undefined, headers)).json()).toBeNull();
  expect((await send("DELETE", `/api/v1/devices/${linked.deviceId}`, undefined, headers)).status).toBe(401);
});

test("the endpoint that returns full session tokens is not reachable", async () => {
  const cookie = await signIn("sam");
  const login = await startLogin();
  await decide(login.user_code, cookie, "approve");
  const response = await send("POST", "/api/auth/device/token", {
    grant_type: "urn:ietf:params:oauth:grant-type:device_code",
    device_code: login.device_code,
    client_id: COLLECTOR_CLIENT_ID,
  });
  expect(response.status).toBe(404);
});

test("only the owner can revoke a device, and revoking stops its token", async () => {
  const samCookie = await signIn("sam");
  const alexCookie = await signIn("alex");
  const linked = await linkDevice(samCookie);
  const path = `/api/v1/devices/${linked.deviceId}`;
  expect((await send("DELETE", path, undefined, { Cookie: alexCookie })).status).toBe(404);
  expect((await status(linked.deviceToken)).status).toBe(200);
  expect((await send("DELETE", path, undefined, { Cookie: samCookie })).status).toBe(204);
  expect((await status(linked.deviceToken)).status).toBe(401);
});

test("someone else cannot approve a login already claimed by another user", async () => {
  const samCookie = await signIn("sam");
  const alexCookie = await signIn("alex");
  const login = await startLogin();
  await send("GET", `/api/auth/device?user_code=${login.user_code}`, undefined, { Cookie: samCookie });
  const body = { userCode: login.user_code, shares: [] };
  const response = await send("POST", "/api/v1/device/approve", body, { Cookie: alexCookie });
  expect(response.status).toBeGreaterThanOrEqual(400);
  expect(response.status).toBeLessThan(500);
  expect((await poll(login.device_code)).status).toBe(400);
});

test.each([["another Workspace domain", "other.com"], ["a personal account", ""]])(
  "Google sign-in rejects %s even with a matching email",
  async (_description, hostedDomain) => {
    expect(await signIn("mallory", hostedDomain)).not.toContain("session_token");
    expect(database.select().from(user).all()).toHaveLength(0);
  },
);

test("unknown collectors and malformed requests are rejected", async () => {
  expect((await send("POST", "/api/auth/device/code", { client_id: "something-else" })).status).toBe(400);
  expect((await send("POST", "/api/v1/device/token", { deviceCode: "x" })).status).toBe(400);
  expect((await poll("not-a-real-code")).status).toBe(400);
  expect((await status("tcd_wrong")).status).toBe(401);
  expect(database.select().from(deviceCode).all()).toHaveLength(0);
});
