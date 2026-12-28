// Used only by `pnpm db:auth-schema` to generate src/db/auth-schema.ts.
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { createAuth } from "../src/auth.js";

export const auth = createAuth(drizzle(new Database(":memory:")), {
  baseUrl: "http://localhost:3000",
  secret: "schema-generation-only-not-a-real-secret",
  googleClientId: "unused",
  googleClientSecret: "unused",
});
