// Everything the collector sends over the network goes through this file.
import type { CollectorStatus, LinkedDevice, UploadResult, UsageUpload } from "@gumball/shared";
import { describeUpdate, gumball } from "./invocation.js";

const CLIENT_ID = "gumball-collector";
const REQUEST_TIMEOUT_IN_MILLISECONDS = 30_000;

function describeFailure(status: number, code: string): string {
  if (code === "collector_outdated") return `This version of Gumball is too old for the server. Update it with: ${describeUpdate()}`;
  if (code === "rate_limited") return "The server asked this machine to slow down. Try again in a few minutes.";
  if (status === 401) return `The server no longer recognizes this device. Link it again with: ${gumball("setup")}`;
  return `The server answered with ${status} (${code})`;
}

export class ServerError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(describeFailure(status, code));
  }
}

export function isLocalServer(serverUrl: string): boolean {
  return ["localhost", "127.0.0.1", "[::1]"].includes(new URL(serverUrl).hostname);
}

/** Accepts only HTTPS, except for a server running on this machine. */
export function normalizeServerUrl(value: string): string {
  const url = new URL(value);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && isLocalServer(value))) {
    throw new Error("The server address must start with https://");
  }
  return url.origin;
}

async function request<T>(
  serverUrl: string,
  method: string,
  path: string,
  options: { token?: string; body?: unknown } = {},
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(serverUrl + path, {
      method,
      redirect: "error",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_IN_MILLISECONDS),
      headers: {
        ...(options.token && { Authorization: `Bearer ${options.token}` }),
        ...(options.body !== undefined && { "Content-Type": "application/json" }),
      },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
  } catch (error) {
    const { message, cause } = error as Error;
    throw new Error(`Could not reach ${serverUrl}: ${cause instanceof Error ? cause.message : message}`);
  }
  const body: any = response.status === 204 ? undefined : await response.json().catch(() => undefined);
  if (!response.ok) throw new ServerError(response.status, String(body?.error ?? "unknown"));
  return body as T;
}

interface DeviceCode {
  device_code: string;
  user_code: string;
  verification_uri_complete: string;
  interval: number;
}

export const requestDeviceCode = (serverUrl: string) =>
  request<DeviceCode>(serverUrl, "POST", "/api/auth/device/code", { body: { client_id: CLIENT_ID } });

const wait = (seconds: number) => new Promise((resolve) => setTimeout(resolve, seconds * 1000));

/** Polls until the user approves, denies, or lets the code expire. */
export async function waitForApproval(
  serverUrl: string,
  code: DeviceCode,
  deviceName: string,
): Promise<LinkedDevice> {
  let interval = code.interval;
  for (;;) {
    await wait(interval);
    try {
      return await request<LinkedDevice>(serverUrl, "POST", "/api/v1/device/token", {
        body: { deviceCode: code.device_code, deviceName },
      });
    } catch (error) {
      if (!(error instanceof ServerError)) throw error;
      if (error.code === "authorization_pending") continue;
      if (error.code === "slow_down") {
        interval += 5;
        continue;
      }
      if (error.code === "access_denied") throw new Error("The login was denied.");
      if (error.code === "expired_token") throw new Error("The login code expired. Please try again.");
      throw error;
    }
  }
}

export const sendUsage = (serverUrl: string, token: string, upload: UsageUpload) =>
  request<UploadResult>(serverUrl, "POST", "/api/v1/usage", { token, body: upload });

export const fetchStatus = (serverUrl: string, token: string) =>
  request<CollectorStatus>(serverUrl, "GET", "/api/v1/collector/status", { token });

export const revokeDevice = (serverUrl: string, token: string) =>
  request<void>(serverUrl, "DELETE", "/api/v1/collector/device", { token });
