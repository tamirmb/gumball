// The daily job. Removes what has expired, and is safe to run at any time.
import { readdirSync, rmSync, statSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { lt, lte, or } from "drizzle-orm";
import { SNAPSHOT_SUFFIX, type AppDatabase } from "./db/database.js";
import { deviceCode, invites, session, verification } from "./db/schema.js";

const DAY_IN_MILLISECONDS = 86_400_000;
/** Snapshots hold deleted data, so they are kept no longer than backups. */
const SNAPSHOT_AGE_IN_DAYS = 30;

export function cleanUp(database: AppDatabase): void {
  const now = new Date();
  database.delete(session).where(lt(session.expiresAt, now)).run();
  database.delete(verification).where(lt(verification.expiresAt, now)).run();
  database.delete(deviceCode).where(lt(deviceCode.expiresAt, now)).run();
  database.delete(invites).where(or(lt(invites.expiresAt, now), lte(invites.remainingUses, 0))).run();

  const databasePath = database.$client.name;
  for (const name of readdirSync(dirname(databasePath))) {
    if (!name.startsWith(basename(databasePath) + SNAPSHOT_SUFFIX)) continue;
    const path = join(dirname(databasePath), name);
    if (now.getTime() - statSync(path).mtimeMs > SNAPSHOT_AGE_IN_DAYS * DAY_IN_MILLISECONDS) rmSync(path);
  }
}

/** Runs now and then once a day. Returns a function that stops it. */
export function cleanUpDaily(database: AppDatabase): () => void {
  const run = () => {
    try {
      cleanUp(database);
    } catch (error) {
      console.error("The daily clean-up failed and will be tried again tomorrow", error);
    }
  };
  run();
  const timer = setInterval(run, DAY_IN_MILLISECONDS);
  return () => clearInterval(timer);
}
