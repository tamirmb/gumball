import {
  usageUploadSchema,
  type CollectorStatus,
  type DeviceSummary,
  type LinkedDevice,
} from "@tokencount/shared";
import { APIError } from "better-auth/api";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { createMiddleware } from "hono/factory";
import { secureHeaders } from "hono/secure-headers";
import * as z from "zod";
import { COLLECTOR_CLIENT_ID, type Auth } from "./auth.js";
import type { AppDatabase } from "./db/database.js";
import { createDevice, findActiveDevice, listActiveDevices, revokeDevice } from "./devices.js";
import { listHourlyUsage, storeUsage } from "./usage.js";

const DAY_IN_MILLISECONDS = 86_400_000;

const deviceTokenRequest = z.object({
  deviceCode: z.string().min(1).max(191),
  deviceName: z.string().trim().min(1).max(100),
});

const usageQuery = z.object({ days: z.coerce.number().int().min(1).max(366).default(30) });

type ActiveDevice = NonNullable<ReturnType<typeof findActiveDevice>>;

export function createApp(database: AppDatabase, auth: Auth) {
  const app = new Hono();

  /** For the collector: requires an upload-only device token. */
  const requireDevice = createMiddleware<{ Variables: { linked: ActiveDevice } }>(
    async (context, next) => {
      const token = /^Bearer (\S+)$/.exec(context.req.header("Authorization") ?? "")?.[1];
      const linked = token ? findActiveDevice(database, token) : undefined;
      if (!linked) return context.json({ error: "unauthorized" }, 401);
      context.set("linked", linked);
      await next();
    },
  );

  /** For the site: requires a browser session. */
  const requireUser = createMiddleware<{ Variables: { userId: string } }>(async (context, next) => {
    const session = await auth.api.getSession({ headers: context.req.raw.headers });
    if (!session) return context.json({ error: "unauthorized" }, 401);
    context.set("userId", session.user.id);
    await next();
  });

  app.use(secureHeaders());
  app.use("/api/*", async (context, next) => {
    await next();
    context.header("Cache-Control", "no-store");
  });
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
      const device = createDevice(database, found.user.id, request.data.deviceName);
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
    const upload = usageUploadSchema.safeParse(await context.req.json().catch(() => null));
    if (!upload.success) return context.json({ error: "invalid_request" }, 400);
    return context.json(storeUsage(database, context.get("linked").device, upload.data));
  });

  app.get("/api/v1/me/usage", requireUser, (context) => {
    const query = usageQuery.safeParse(context.req.query());
    if (!query.success) return context.json({ error: "invalid_request" }, 400);
    const since = new Date(Date.now() - query.data.days * DAY_IN_MILLISECONDS);
    return context.json(listHourlyUsage(database, context.get("userId"), since));
  });

  app.get("/api/v1/me/devices", requireUser, (context) =>
    context.json(
      listActiveDevices(database, context.get("userId")).map(
        (device): DeviceSummary => ({
          id: device.id,
          name: device.name,
          createdAt: device.createdAt.toISOString(),
          lastSyncAt: device.lastSyncAt?.toISOString() ?? null,
        }),
      ),
    ),
  );

  app.delete("/api/v1/devices/:id", requireUser, (context) => {
    if (!revokeDevice(database, context.get("userId"), context.req.param("id"))) {
      return context.json({ error: "not_found" }, 404);
    }
    return context.body(null, 204);
  });

  app.all("/api/*", (context) => context.json({ error: "not_found" }, 404));

  return app;
}
