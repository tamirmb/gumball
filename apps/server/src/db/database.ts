import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import * as schema from "./schema.js";

const migrationsFolder = fileURLToPath(new URL("../../migrations", import.meta.url));

export function openDatabase(path: string) {
  const client = new Database(path);
  client.pragma("journal_mode = WAL");
  client.pragma("busy_timeout = 5000");
  client.pragma("foreign_keys = ON");
  const database = drizzle(client, { schema });
  migrate(database, { migrationsFolder });
  return database;
}

export type AppDatabase = ReturnType<typeof openDatabase>;
