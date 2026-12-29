// Importing this file gives each test a fresh server, database and fake Google.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, vi } from "vitest";
import { createApp } from "../src/app.js";
import { COLLECTOR_CLIENT_ID, createAuth } from "../src/auth.js";
import { openDatabase, type AppDatabase } from "../src/db/database.js";
import type { ShareChoice } from "../src/devices.js";
import type { RateLimits } from "../src/rateLimit.js";

const BASE_URL = "http://localhost:3000";
let directory: string;
export let database: AppDatabase;
let app: ReturnType<typeof createApp>;
let googleProfile: Record<string, unknown>;

function encode(value: unknown) {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

/** Starts over with the same data. Tests can lower some rate limits to reach them quickly. */
export function startApp(rateLimits: Partial<RateLimits> = {}) {
  app = createApp(
    database,
    createAuth(database, {
      baseUrl: BASE_URL,
      secret: "test-secret-that-is-long-enough-for-signing",
      googleClientId: "test-client",
      googleClientSecret: "test-client-secret",
      googleHostedDomain: "example.com",
    }),
    { baseUrl: BASE_URL, orgCreators: ["sam@example.com", "olga@example.com"], rateLimits },
  );
}

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), "gumball-test-"));
  database = openDatabase(join(directory, "test.db"));
  startApp();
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

export function send(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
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
export async function signIn(name: string, hostedDomain: string | undefined = "example.com") {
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

export async function startLogin() {
  const response = await send("POST", "/api/auth/device/code", { client_id: COLLECTOR_CLIENT_ID });
  expect(response.status).toBe(200);
  return (await response.json()) as { device_code: string; user_code: string };
}

export async function decide(userCode: string, cookie: string, decision: "approve" | "deny", shares: ShareChoice[] = []) {
  const claim = await send("GET", `/api/auth/device?user_code=${userCode}`, undefined, { Cookie: cookie });
  expect(claim.status).toBe(200);
  return decision === "approve"
    ? send("POST", "/api/v1/device/approve", { userCode, shares }, { Cookie: cookie })
    : send("POST", "/api/auth/device/deny", { userCode }, { Cookie: cookie });
}

export function poll(code: string) {
  return send("POST", "/api/v1/device/token", { deviceCode: code, deviceName: "work laptop" });
}

export function status(token: string) {
  return send("GET", "/api/v1/collector/status", undefined, { Authorization: `Bearer ${token}` });
}

export async function linkDevice(cookie: string, shares: ShareChoice[] = []) {
  const login = await startLogin();
  expect((await decide(login.user_code, cookie, "approve", shares)).status).toBe(204);
  const response = await poll(login.device_code);
  expect(response.status).toBe(200);
  return (await response.json()) as { deviceId: string; deviceToken: string };
}
