// Limits how often one computer or account may call the API. The counts live in
// memory, which is enough because exactly one copy of the app runs at a time.
// A restart forgets them. Better Auth has its own limits for /api/auth.
import { isIP } from "node:net";
import type { Context } from "hono";
import { createMiddleware } from "hono/factory";

export interface RateLimit {
  requests: number;
  seconds: number;
}

/**
 * Limits by address have to fit a whole office behind one address, so they are
 * generous. Limits by device or person can be tighter.
 */
export const RATE_LIMITS = {
  /** Everything from one address, including requests with a wrong token or without a session. */
  address: { requests: 1200, seconds: 60 },
  /** A login asks every 5 seconds, so 50 people can link a computer at the same moment. */
  loginByAddress: { requests: 600, seconds: 60 },
  /** Joining takes two requests. At this pace, guessing a 40-bit code is hopeless. */
  inviteByAddress: { requests: 600, seconds: 600 },
  publicByAddress: { requests: 300, seconds: 60 },
  /** Guesses at a secret by a signed-in person: invites and login codes. */
  guessByPerson: { requests: 30, seconds: 600 },
  /** Normally one every few minutes. A first upload of 100,000 hourly totals takes 200. */
  uploadByDevice: { requests: 300, seconds: 600 },
  collectorByDevice: { requests: 60, seconds: 60 },
  person: { requests: 300, seconds: 60 },
  /** Reports and exports add up many rows, and every other request waits meanwhile. */
  reportByPerson: { requests: 60, seconds: 60 },
  newGroupByPerson: { requests: 10, seconds: 3600 },
} satisfies Record<string, RateLimit>;

export type RateLimitName = keyof typeof RATE_LIMITS;
export type RateLimits = Record<RateLimitName, RateLimit>;

/** Per limit. At about 100 bytes each, all limits together stay far below 100 MB. */
const MOST_KEYS = 50_000;

export class RateLimiter {
  /** In the order in which the windows end, because all windows are equally long. */
  readonly #windows = new Map<string, { count: number; endsAt: number }>();

  constructor(
    readonly limit: RateLimit,
    readonly mostKeys = MOST_KEYS,
  ) {}

  get size(): number {
    return this.#windows.size;
  }

  /** Counts one request. Returns 0 if it is allowed, or the seconds to wait. */
  count(key: string, now = Date.now()): number {
    const length = this.limit.seconds * 1000;
    let window = this.#windows.get(key);
    // An end too far away means the clock was set back.
    if (!window || window.endsAt <= now || window.endsAt > now + length) {
      this.#windows.delete(key);
      this.#makeRoom(now);
      window = { count: 0, endsAt: now + length };
      this.#windows.set(key, window);
    }
    if (window.count >= this.limit.requests) return Math.ceil((window.endsAt - now) / 1000);
    window.count += 1;
    return 0;
  }

  /** Forgets what has ended, and the oldest window if that is not enough. */
  #makeRoom(now: number): void {
    for (const [key, { endsAt }] of this.#windows) {
      if (endsAt > now && this.#windows.size < this.mostKeys) return;
      this.#windows.delete(key);
    }
  }
}

/**
 * The address to count a request under. Caddy replaces any X-Forwarded-For sent by
 * the client, and the last entry is always the one added by our own proxy. Requests
 * without a usable one did not come through it, and all share a single count.
 */
export function clientAddress(forwardedFor: string | undefined): string {
  const address = forwardedFor?.split(",").at(-1)?.trim() ?? "";
  const version = isIP(address);
  if (version === 0) return "unknown";
  if (version === 4) return address;
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address)?.[1];
  if (mapped) return mapped;
  // One IPv6 customer controls at least a /64, which is the first four groups.
  const [start = "", end] = address.split("::");
  const first = start ? start.split(":") : [];
  const last = end ? end.split(":") : [];
  const zeros = end === undefined ? [] : Array<string>(Math.max(0, 8 - first.length - last.length)).fill("0");
  return [...first, ...zeros, ...last].slice(0, 4).map((group) => Number.parseInt(group, 16).toString(16)).join(":");
}

export function createRateLimits(changes: Partial<RateLimits> = {}) {
  const limits: RateLimits = { ...RATE_LIMITS, ...changes };
  const limiters = Object.fromEntries(
    Object.entries(limits).map(([name, limit]) => [name, new RateLimiter(limit)]),
  ) as Record<RateLimitName, RateLimiter>;

  /** Counts the request, and returns the refusal to send if there were too many. */
  const refuse = (context: Context, name: RateLimitName, key: string): Response | undefined => {
    const wait = limiters[name].count(key);
    if (wait === 0) return undefined;
    context.header("Retry-After", String(wait));
    return context.json({ error: "rate_limited" }, 429);
  };
  const byAddress = (name: RateLimitName) =>
    createMiddleware(async (context, next) => {
      const refusal = refuse(context, name, clientAddress(context.req.header("X-Forwarded-For")));
      if (refusal) return refusal;
      await next();
    });
  return { refuse, byAddress };
}

/** The limits for a signed-in person's request, the strictest first. */
export function limitsForPerson(method: string, path: string): RateLimitName[] {
  const route = path.replace(/^\/api\/v1/, "");
  if (route.startsWith("/invites/") || route === "/device/approve") return ["guessByPerson", "person"];
  if (method === "POST" && route === "/orgs") return ["newGroupByPerson", "person"];
  if (/^\/(orgs\/[^/]+|me)\/(usage|usage\.csv|export)$/.test(route)) return ["reportByPerson", "person"];
  return ["person"];
}
