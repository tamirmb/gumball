import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createApp } from "../src/app.js";
import { COLLECTOR_CLIENT_ID, createAuth } from "../src/auth.js";
import { openDatabase, type AppDatabase } from "../src/db/database.js";
import { deviceCode, devices, session, user } from "../src/db/schema.js";

const BASE_URL = "http://localhost:3000";
let directory: string;
let database: AppDatabase;
let app: ReturnType<typeof createApp>;
let googleProfile: Record<string, unknown>;

function encode(value: unknown) {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), "tokencount-test-"));
  database = openDatabase(join(directory, "test.db"));
  app = createApp(
    database,
    createAuth(database, {
      baseUrl: BASE_URL,
      secret: "test-secret-that-is-long-enough-for-signing",
      googleClientId: "test-client",
      googleClientSecret: "test-client-secret",
      googleHostedDomain: "example.com",
    }),
  );
  // Stands in for Google's token endpoint. Any other outbound request fails the test.
  vi.stubGlobal("fetch", async (input: string | URL | Request) => {
    const url = input instanceof Request ? input.url : String(input);
    if (url !== "https://oauth2.googleapis.com/token") throw new Error(`Unexpected fetch: ${url}`);
    return Response.json({
      access_token: "google-access-token",
      token_type: "Bearer",
      expires_in: 3600,
      id_token: `${encode({ alg: "RS256" })}.${encode(googleProfile)}.signature`,
    });
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  database.$client.close();
  rmSync(directory, { recursive: true });
});

function send(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
  return app.request(BASE_URL + path, {
    method,
    headers: { "Content-Type": "application/json", Origin: BASE_URL, ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

function cookiesFrom(response: Response) {
  return response.headers.getSetCookie().map((cookie) => cookie.split(";")[0]).join("; ");
}

/** Runs the real redirect flow and returns the browser's cookies afterwards. */
async function signIn(name: string, hostedDomain: string | undefined = "example.com") {
  googleProfile = {
    sub: `google-${name}`,
    name,
    email: `${name}@example.com`,
    email_verified: true,
    hd: hostedDomain,
  };
  const start = await send("POST", "/api/auth/sign-in/social", { provider: "google", callbackURL: "/" });
  expect(start.status).toBe(200);
  const { url } = (await start.json()) as { url: string };
  const state = new URL(url).searchParams.get("state");
  const callback = await send("GET", `/api/auth/callback/google?code=test&state=${state}`, undefined, {
    Cookie: cookiesFrom(start),
  });
  expect(callback.status).toBe(302);
  return cookiesFrom(callback);
}

async function startLogin() {
  const response = await send("POST", "/api/auth/device/code", { client_id: COLLECTOR_CLIENT_ID });
  expect(response.status).toBe(200);
  return (await response.json()) as { device_code: string; user_code: string };
}

async function decide(userCode: string, cookie: string, decision: "approve" | "deny") {
  const claim = await send("GET", `/api/auth/device?user_code=${userCode}`, undefined, { Cookie: cookie });
  expect(claim.status).toBe(200);
  return send("POST", `/api/auth/device/${decision}`, { userCode }, { Cookie: cookie });
}

function poll(code: string) {
  return send("POST", "/api/v1/device/token", { deviceCode: code, deviceName: "work laptop" });
}

function status(token: string) {
  return send("GET", "/api/v1/collector/status", undefined, { Authorization: `Bearer ${token}` });
}

async function linkDevice(cookie: string) {
  const login = await startLogin();
  expect((await decide(login.user_code, cookie, "approve")).status).toBe(200);
  const response = await poll(login.device_code);
  expect(response.status).toBe(200);
  return (await response.json()) as { deviceId: string; deviceToken: string };
}

test("approved login gives the collector a working device token", async () => {
  const cookie = await signIn("sam");
  const sessionsBefore = database.select().from(session).all();
  expect(sessionsBefore).toHaveLength(1);

  const linked = await linkDevice(cookie);
  expect(Object.keys(linked).sort()).toEqual(["deviceId", "deviceToken"]);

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
  const response = await send("POST", "/api/auth/device/approve", { userCode: login.user_code }, { Cookie: alexCookie });
  expect(response.status).toBe(403);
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
