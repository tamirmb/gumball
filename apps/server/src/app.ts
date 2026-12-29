import {
  PUBLIC_HANDLE,
  PUBLIC_PERIODS,
  usageUploadSchema,
  type CollectorStatus,
  type LinkedDevice,
} from "@gumball/shared";
import { APIError } from "better-auth/api";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { createMiddleware } from "hono/factory";
import { HTTPException } from "hono/http-exception";
import { secureHeaders } from "hono/secure-headers";
import * as z from "zod";
import { deleteAccount, exportAccount } from "./account.js";
import { COLLECTOR_CLIENT_ID, type Auth } from "./auth.js";
import { isCollectorOutdated } from "./collectorVersion.js";
import type { AppDatabase } from "./db/database.js";
import {
  createDevice,
  deleteDevice,
  findActiveDevice,
  listDevices,
  loadShareChoices,
  requireRoomForDevice,
  revokeDevice,
  saveShareChoices,
  shareDevice,
  stopSharingDevice,
} from "./devices.js";
import { forbidden, RequestError } from "./errors.js";
import { createOrgRoutes, readBody, type UserEnvironment } from "./orgRoutes.js";
import { createRateLimits, limitsForPerson, type RateLimits } from "./rateLimit.js";
import {
  describePublicProfile,
  leavePublicLeaderboard,
  listPublicLeaderboard,
  savePublicProfile,
} from "./publicLeaderboard.js";
import { listHourlyUsage, storeUsage } from "./usage.js";

const DAY_IN_MILLISECONDS = 86_400_000;

const deviceTokenRequest = z.object({
  deviceCode: z.string().min(1).max(191),
  deviceName: z.string().trim().min(1).max(100),
});

const deviceApproval = z.strictObject({
  userCode: z.string().min(1).max(191),
  shares: z
    .array(z.strictObject({ orgId: z.string().min(1).max(100), includeHistory: z.boolean() }))
    .max(50),
});

const usageQuery = z.object({ days: z.coerce.number().int().min(1).max(366).default(30) });

const publicQuery = z.strictObject({
  period: z.enum(PUBLIC_PERIODS).default("month"),
  page: z.coerce.number().int().min(1).max(100_000).default(1),
});

const publicProfile = z.strictObject({
  handle: z
    .string()
    .trim()
    .toLowerCase()
    .min(PUBLIC_HANDLE.minLength)
    .max(PUBLIC_HANDLE.maxLength)
    .regex(new RegExp(`^${PUBLIC_HANDLE.pattern}$`)),
  devices: z
    .array(z.strictObject({ id: z.string().min(1).max(100), start: z.enum(["unchanged", "now", "30days"]) }))
    .max(100),
});

export interface AppConfig {
  baseUrl: string;
  /** Emails allowed to create orgs, in lower case, or "any". */
  orgCreators: string[] | "any";
  /** Replaces some of the usual limits, for tests. */
  rateLimits?: Partial<RateLimits>;
}

type ActiveDevice = NonNullable<ReturnType<typeof findActiveDevice>>;

export function createApp(database: AppDatabase, auth: Auth, config: AppConfig) {
  const siteOrigin = new URL(config.baseUrl).origin;
  const app = new Hono();
  const { refuse, byAddress } = createRateLimits(config.rateLimits);

  /** For the collector: requires an upload-only device token. */
  const requireDevice = createMiddleware<{ Variables: { linked: ActiveDevice } }>(
    async (context, next) => {
      const token = /^Bearer (\S+)$/.exec(context.req.header("Authorization") ?? "")?.[1];
      const linked = token ? findActiveDevice(database, token) : undefined;
      if (!linked) return context.json({ error: "unauthorized" }, 401);
      const limit = context.req.path === "/api/v1/usage" ? "uploadByDevice" : "collectorByDevice";
      const refusal = refuse(context, limit, linked.device.id);
      if (refusal) return refusal;
      context.set("linked", linked);
      await next();
    },
  );

  /** For the site: requires a browser session. */
  const requireUser = createMiddleware<UserEnvironment>(async (context, next) => {
    // Some paths match two routes that ask for this. Check and count them once.
    if (context.get("user")) return next();
    // Browsers always send Origin with changes, so another site cannot act for the user.
    if (context.req.method !== "GET" && context.req.header("Origin") !== siteOrigin) throw forbidden();
    const session = await auth.api.getSession({ headers: context.req.raw.headers });
    if (!session) return context.json({ error: "unauthorized" }, 401);
    for (const limit of limitsForPerson(context.req.method, context.req.path)) {
      const refusal = refuse(context, limit, session.user.id);
      if (refusal) return refusal;
    }
    context.set("user", session.user);
    await next();
  });

  app.use(
    secureHeaders({
      contentSecurityPolicy: {
        defaultSrc: ["'self'"],
        imgSrc: ["'self'", "data:"],
        objectSrc: ["'none'"],
        baseUri: ["'none'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
      },
    }),
  );
  app.use("/api/*", async (context, next) => {
    await next();
    context.header("Cache-Control", "no-store");
  });
  // Before anything reads the body or looks up a token, so that failed attempts count too.
  app.use("/api/v1/*", byAddress("address"));
  app.use("/api/v1/device/token", byAddress("loginByAddress"));
  app.use("/api/v1/invites/*", byAddress("inviteByAddress"));
  app.use("/api/v1/public/*", byAddress("publicByAddress"));
  app.use("/api/*", bodyLimit({ maxSize: 1024 * 1024 }));

  app.get("/healthz", (context) => {
    database.$client.prepare("SELECT 1").get();
    return context.json({ status: "ok" });
  });

  app.on(["GET", "POST"], "/api/auth/*", (context) => auth.handler(context.req.raw));

  // The collector polls this until the user approves the login in a browser.
  app.post("/api/v1/device/token", async (context) => {
    const request = deviceTokenRequest.safeParse(await context.req.json().catch(() => null));
    if (!request.success) return context.json({ error: "invalid_request" }, 400);

    const shares = loadShareChoices(database, request.data.deviceCode);
    let sessionToken: string;
    try {
      const redeemed = await auth.api.deviceToken({
        body: {
          grant_type: "urn:ietf:params:oauth:grant-type:device_code",
          device_code: request.data.deviceCode,
          client_id: COLLECTOR_CLIENT_ID,
        },
      });
      sessionToken = redeemed.access_token;
    } catch (error) {
      if (error instanceof APIError && error.statusCode === 400) {
        return context.json({ error: String(error.body?.error ?? "invalid_request") }, 400);
      }
      throw error;
    }

    // Redeeming the code creates a full session. Use it only to learn who
    // approved the device, and always end it before responding.
    const { internalAdapter } = await auth.$context;
    try {
      const found = await internalAdapter.findSession(sessionToken);
      if (!found) throw new Error("Redeemed device code has no session");
      const device = createDevice(database, found.user.id, request.data.deviceName, shares);
      return context.json({
        deviceId: device.id,
        deviceToken: device.token,
        accountEmail: found.user.email,
      } satisfies LinkedDevice);
    } finally {
      await internalAdapter.deleteSession(sessionToken);
    }
  });

  app.get("/api/v1/collector/status", requireDevice, (context) => {
    const { device, accountEmail } = context.get("linked");
    return context.json({
      deviceId: device.id,
      deviceName: device.name,
      accountEmail,
      lastSyncAt: device.lastSyncAt?.toISOString() ?? null,
    } satisfies CollectorStatus);
  });

  app.delete("/api/v1/collector/device", requireDevice, (context) => {
    const { device } = context.get("linked");
    revokeDevice(database, device.userId, device.id);
    return context.body(null, 204);
  });

  app.post("/api/v1/usage", requireDevice, async (context) => {
    const body: unknown = await context.req.json().catch(() => null);
    if (isCollectorOutdated(body)) return context.json({ error: "collector_outdated" }, 426);
    const upload = usageUploadSchema.safeParse(body);
    if (!upload.success) return context.json({ error: "invalid_request" }, 400);
    return context.json(storeUsage(database, context.get("linked").device, upload.data));
  });

  app.get("/api/v1/me/usage", requireUser, (context) => {
    const query = usageQuery.safeParse(context.req.query());
    if (!query.success) return context.json({ error: "invalid_request" }, 400);
    const since = new Date(Date.now() - query.data.days * DAY_IN_MILLISECONDS);
    return context.json(listHourlyUsage(database, context.get("user").id, since));
  });

  app.get("/api/v1/me/export", requireUser, (context) => {
    context.header("Content-Disposition", 'attachment; filename="gumball.json"');
    return context.json(exportAccount(database, context.get("user").id));
  });

  app.delete("/api/v1/me", requireUser, async (context) => {
    const { email } = await readBody(context, z.strictObject({ email: z.string() }));
    const me = context.get("user");
    if (email.toLowerCase() !== me.email.toLowerCase()) throw new RequestError(400, "invalid_request");
    deleteAccount(database, me.id);
    return context.body(null, 204);
  });

  // The only report that needs no sign-in.
  app.get("/api/v1/public/leaderboard", async (context) => {
    const query = publicQuery.safeParse(context.req.query());
    if (!query.success) return context.json({ error: "invalid_request" }, 400);
    const session = await auth.api.getSession({ headers: context.req.raw.headers });
    return context.json(listPublicLeaderboard(database, query.data, session?.user.id));
  });

  app.get("/api/v1/me/public-profile", requireUser, (context) =>
    context.json(describePublicProfile(database, context.get("user").id)),
  );

  app.put("/api/v1/me/public-profile", requireUser, async (context) => {
    savePublicProfile(database, context.get("user").id, await readBody(context, publicProfile));
    return context.body(null, 204);
  });

  app.delete("/api/v1/me/public-profile", requireUser, (context) => {
    leavePublicLeaderboard(database, context.get("user").id);
    return context.body(null, 204);
  });

  app.get("/api/v1/me/devices", requireUser, (context) =>
    context.json(listDevices(database, context.get("user").id)),
  );

  // Approving goes through here instead of Better Auth's own endpoint, so the
  // person's sharing choices are always recorded with the approval.
  app.post("/api/v1/device/approve", requireUser, async (context) => {
    const input = await readBody(context, deviceApproval);
    const userCode = input.userCode.replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
    const { headers } = context.req.raw;
    requireRoomForDevice(database, context.get("user").id);
    try {
      await auth.api.deviceVerify({ query: { user_code: userCode }, headers });
      saveShareChoices(database, context.get("user").id, userCode, input.shares);
      await auth.api.deviceApprove({ body: { userCode }, headers });
    } catch (error) {
      if (error instanceof APIError && error.statusCode < 500) {
        throw new RequestError(400, String(error.body?.error ?? "invalid_request"));
      }
      throw error;
    }
    return context.body(null, 204);
  });

  app.put("/api/v1/devices/:id/shares/:orgId", requireUser, async (context) => {
    const { includeHistory } = await readBody(context, z.strictObject({ includeHistory: z.boolean() }));
    const { id, orgId } = context.req.param();
    shareDevice(database, context.get("user").id, id, { orgId, includeHistory });
    return context.body(null, 204);
  });

  app.delete("/api/v1/devices/:id/shares/:orgId", requireUser, (context) => {
    const { id, orgId } = context.req.param();
    stopSharingDevice(database, context.get("user").id, id, orgId);
    return context.body(null, 204);
  });

  app.delete("/api/v1/devices/:id", requireUser, (context) => {
    if (!revokeDevice(database, context.get("user").id, context.req.param("id"))) {
      return context.json({ error: "not_found" }, 404);
    }
    return context.body(null, 204);
  });

  app.delete("/api/v1/devices/:id/usage", requireUser, (context) => {
    deleteDevice(database, context.get("user").id, context.req.param("id"));
    return context.body(null, 204);
  });

  app.route(
    "/api/v1",
    createOrgRoutes(
      database,
      requireUser,
      (email) => config.orgCreators === "any" || config.orgCreators.includes(email.toLowerCase()),
    ),
  );

  app.onError((error, context) => {
    if (error instanceof RequestError) return context.json({ error: error.code }, error.status);
    if (error instanceof HTTPException) return error.getResponse();
    console.error(error);
    return context.json({ error: "internal_error" }, 500);
  });

  app.all("/api/*", (context) => context.json({ error: "not_found" }, 404));

  return app;
}
