import { APIError } from "better-auth/api";
import { Hono } from "hono";
import * as z from "zod";
import { COLLECTOR_CLIENT_ID, type Auth } from "./auth.js";
import type { AppDatabase } from "./db/database.js";
import { createDevice, findActiveDevice, revokeDevice } from "./devices.js";

const deviceTokenRequest = z.object({
  deviceCode: z.string().min(1).max(191),
  deviceName: z.string().trim().min(1).max(100),
});

export function createApp(database: AppDatabase, auth: Auth) {
  const app = new Hono();

  app.on(["GET", "POST"], "/api/auth/*", (context) => auth.handler(context.req.raw));

  // The collector polls this until the user approves the login in a browser.
  app.post("/api/v1/device/token", async (context) => {
    context.header("Cache-Control", "no-store");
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
      return context.json({ deviceId: device.id, deviceToken: device.token });
    } finally {
      await internalAdapter.deleteSession(sessionToken);
    }
  });

  app.get("/api/v1/collector/status", (context) => {
    const token = /^Bearer (\S+)$/.exec(context.req.header("Authorization") ?? "")?.[1];
    const device = token ? findActiveDevice(database, token) : undefined;
    if (!device) return context.json({ error: "unauthorized" }, 401);
    return context.json({
      deviceId: device.id,
      deviceName: device.name,
      lastSyncAt: device.lastSyncAt?.toISOString() ?? null,
    });
  });

  app.delete("/api/v1/devices/:id", async (context) => {
    const session = await auth.api.getSession({ headers: context.req.raw.headers });
    if (!session) return context.json({ error: "unauthorized" }, 401);
    if (!revokeDevice(database, session.user.id, context.req.param("id"))) {
      return context.json({ error: "not_found" }, 404);
    }
    return context.body(null, 204);
  });

  return app;
}
