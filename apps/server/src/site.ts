import { serveStatic } from "@hono/node-server/serve-static";
import type { Hono } from "hono";

/** Serves the built site next to the API. Must be added after all API routes. */
export function serveSite(app: Hono, root: string): void {
  app.use(async (context, next) => {
    await next();
    // Built assets have a hash in their name, so they never change. Everything else can.
    const isAsset = context.req.path.startsWith("/assets/") && context.res.ok;
    context.header("Cache-Control", isAsset ? "public, max-age=31536000, immutable" : "no-cache");
    // The static file server does not know this type, and would send it as a download.
    if (context.req.path === "/SETUP.md") context.header("Content-Type", "text/markdown; charset=utf-8");
  });
  app.use(serveStatic({ root }));
  // Without this, a missing file would be answered with the page itself.
  app.get("/assets/*", (context) => context.notFound());
  app.get("*", serveStatic({ root, path: "index.html" }));
}
