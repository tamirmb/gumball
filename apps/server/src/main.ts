// Production entry point: serves the API and the built site from one process.
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import * as z from "zod";
import { createApp } from "./app.js";
import { createAuth } from "./auth.js";
import { openDatabase } from "./db/database.js";

const environment = z
  .object({
    BASE_URL: z.url(),
    PORT: z.coerce.number().int().default(3000),
    DATABASE_PATH: z.string().min(1),
    SITE_DIRECTORY: z.string().min(1),
    AUTH_SECRET: z.string().min(32),
    GOOGLE_CLIENT_ID: z.string().min(1),
    GOOGLE_CLIENT_SECRET: z.string().min(1),
    /** Company Workspace domain, or "any" to deliberately allow every Google account. */
    GOOGLE_HOSTED_DOMAIN: z.string().min(1),
    /** Comma-separated emails that may create orgs, or "any". */
    ORG_CREATORS: z.string().min(1),
  })
  .parse(process.env);

const database = openDatabase(environment.DATABASE_PATH);
const auth = createAuth(database, {
  baseUrl: environment.BASE_URL,
  secret: environment.AUTH_SECRET,
  googleClientId: environment.GOOGLE_CLIENT_ID,
  googleClientSecret: environment.GOOGLE_CLIENT_SECRET,
  googleHostedDomain:
    environment.GOOGLE_HOSTED_DOMAIN === "any" ? undefined : environment.GOOGLE_HOSTED_DOMAIN,
});
const app = createApp(database, auth, {
  baseUrl: environment.BASE_URL,
  orgCreators:
    environment.ORG_CREATORS === "any"
      ? "any"
      : environment.ORG_CREATORS.split(",").map((email) => email.trim().toLowerCase()),
});
app.use(serveStatic({ root: environment.SITE_DIRECTORY }));
app.get("*", serveStatic({ root: environment.SITE_DIRECTORY, path: "index.html" }));

const server = serve({ fetch: app.fetch, port: environment.PORT }, () =>
  console.log(`tokencount listening on port ${environment.PORT}`),
);
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => server.close(() => database.$client.close()));
}
