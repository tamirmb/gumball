// Local development server. Adds a sign-in that needs no Google credentials,
// so it only ever listens on this machine and must never be deployed.
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { serve } from "@hono/node-server";
import { eq } from "drizzle-orm";
import { createApp } from "../src/app.js";
import { createAuth } from "../src/auth.js";
import { openDatabase } from "../src/db/database.js";
import { user } from "../src/db/schema.js";
import { serveSite } from "../src/site.js";

const port = Number(process.env.API_PORT ?? 3000);
const baseUrl = `http://localhost:${process.env.WEB_PORT ?? 5173}`;
const databasePath = process.env.DATABASE_PATH ?? "data/dev.db";
mkdirSync(dirname(databasePath), { recursive: true });

const database = openDatabase(databasePath);
const auth = createAuth(database, {
  baseUrl,
  secret: "local-development-only-not-a-real-secret",
  googleClientId: process.env.GOOGLE_CLIENT_ID ?? "not-configured",
  googleClientSecret: process.env.GOOGLE_CLIENT_SECRET ?? "not-configured",
  googleHostedDomain: process.env.GOOGLE_HOSTED_DOMAIN,
  passwordSignInForDevelopment: true,
});
const app = createApp(database, auth, { baseUrl, orgCreators: "any" });

// Several people, so permissions can be tried from both sides.
app.get("/dev/sign-in", async (context) => {
  const person = context.req.query("as") ?? "sam";
  if (!/^[a-z]{1,20}$/.test(person)) return context.text("Use lowercase letters only", 400);
  const account = { email: `${person}@example.com`, password: "local-development" };
  let response = await auth.api.signInEmail({ body: account, asResponse: true });
  if (!response.ok) {
    const name = person[0]!.toUpperCase() + person.slice(1);
    response = await auth.api.signUpEmail({ body: { ...account, name }, asResponse: true });
  }
  database.update(user).set({ hostedDomain: "example.com" }).where(eq(user.email, account.email)).run();
  for (const cookie of response.headers.getSetCookie()) context.header("Set-Cookie", cookie, { append: true });
  const next = context.req.query("next") ?? "/";
  return context.redirect(/^\/(?![/\\])/.test(next) ? next : "/");
});

// Browser tests use the built site, like production does. Otherwise Vite serves it.
if (process.env.SITE_DIRECTORY) serveSite(app, process.env.SITE_DIRECTORY);

serve({ fetch: app.fetch, port, hostname: "127.0.0.1" }, () => console.log(`API ready. Open ${baseUrl}`));
