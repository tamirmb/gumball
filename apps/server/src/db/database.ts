import { rmSync } from "node:fs";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { readMigrationFiles } from "drizzle-orm/migrator";
import * as schema from "./schema.js";

const migrationsFolder = fileURLToPath(new URL("../../migrations", import.meta.url));
export const SNAPSHOT_SUFFIX = "-before-migration-";

/** Keeps a copy next to the database whenever an existing one is about to change shape. */
function takeSnapshotBeforeMigrating(client: Database.Database): void {
  const hasMigrations = client.prepare("SELECT 1 FROM sqlite_master WHERE name = '__drizzle_migrations'").get();
  if (!hasMigrations) return;
  const { applied } = client.prepare("SELECT count(*) AS applied FROM __drizzle_migrations").get() as { applied: number };
  if (applied >= readMigrationFiles({ migrationsFolder }).length) return;
  const path = client.name + SNAPSHOT_SUFFIX + applied;
  rmSync(path, { force: true });
  client.prepare("VACUUM INTO ?").run(path);
  console.log(`Saved a copy of the database to ${path} before migrating it`);
}

export function openDatabase(path: string) {
  const client = new Database(path);
  client.pragma("journal_mode = WAL");
  client.pragma("busy_timeout = 5000");
  client.pragma("foreign_keys = ON");
  // Up to 128 MB. Reports read the usage table several times, and the default of 2 MB makes them 3 times slower.
  client.pragma("cache_size = -131072");
  takeSnapshotBeforeMigrating(client);
  const database = drizzle(client, { schema });
  migrate(database, { migrationsFolder });
  return database;
}

export type AppDatabase = ReturnType<typeof openDatabase>;
