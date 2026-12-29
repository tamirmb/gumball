// Keeps the daily summaries behind the public leaderboard equal to the stored usage.
import type { PublicPeriod } from "@gumball/shared";
import { and, eq, gte, inArray, lt, sql, sum } from "drizzle-orm";
import type { SQLiteColumn } from "drizzle-orm/sqlite-core";
import type { AppDatabase } from "./db/database.js";
import { publicDailyUsage, publicDevices, publicProfiles, usageBuckets } from "./db/schema.js";
import { startOfPeriod } from "./periods.js";
import { findProblem } from "./unusualUsage.js";

const DAY_IN_MILLISECONDS = 86_400_000;
const MEMORY_IN_MILLISECONDS = 60_000;

/** The database itself, or a transaction on it. */
type Connection = Pick<AppDatabase, "select" | "insert" | "delete">;
type DailyUsage = typeof publicDailyUsage.$inferInsert;

const total = (column: SQLiteColumn) => sum(column).mapWith(Number);

type PublicUsage = ReturnType<typeof sumPublicUsage>;
let remembered: { database: AppDatabase; sums: Map<PublicPeriod, { usage: PublicUsage; expiresAt: number }> } | undefined;

export function forgetPublicUsage(): void {
  remembered = undefined;
}

/**
 * Everyone's sums for a period, up to a minute old. Anyone can open the leaderboard
 * without signing in, and adding up a year for many people holds up other requests.
 */
export function loadPublicUsage(database: AppDatabase, period: PublicPeriod): PublicUsage {
  if (remembered?.database !== database) remembered = { database, sums: new Map() };
  const known = remembered.sums.get(period);
  if (known && known.expiresAt > Date.now()) return known.usage;
  const usage = sumPublicUsage(database, period);
  remembered.sums.set(period, { usage, expiresAt: Date.now() + MEMORY_IN_MILLISECONDS });
  return usage;
}

function sumPublicUsage(database: AppDatabase, period: PublicPeriod) {
  const firstDay = startOfPeriod(period, "UTC", new Date())?.toISOString().slice(0, 10);
  const isInPeriod = firstDay === undefined ? undefined : gte(publicDailyUsage.day, firstDay);
  const usage = database
    .select({
      userId: publicDailyUsage.userId,
      model: publicDailyUsage.model,
      speed: publicDailyUsage.speed,
      inputTokens: total(publicDailyUsage.inputTokens),
      outputTokens: total(publicDailyUsage.outputTokens),
      cacheReadTokens: total(publicDailyUsage.cacheReadTokens),
      cacheWrite5mTokens: total(publicDailyUsage.cacheWrite5mTokens),
      cacheWrite1hTokens: total(publicDailyUsage.cacheWrite1hTokens),
      webSearchCount: total(publicDailyUsage.webSearchCount),
    })
    .from(publicDailyUsage)
    .where(isInPeriod)
    .groupBy(publicDailyUsage.userId, publicDailyUsage.model, publicDailyUsage.speed)
    .all();
  const activeDays = new Map(
    database
      .select({
        userId: publicDailyUsage.userId,
        days: sql<number>`count(DISTINCT CASE WHEN ${publicDailyUsage.responseCount} > 0 THEN ${publicDailyUsage.day} END)`,
      })
      .from(publicDailyUsage)
      .where(isInPeriod)
      .groupBy(publicDailyUsage.userId)
      .all()
      .map(({ userId, days }) => [userId, days]),
  );
  return { usage, activeDays };
}

/**
 * Counts someone's public usage again, for some UTC days or for all of them. Counting
 * again instead of adding on is what keeps corrections by newer parsers right.
 * Must run after any change to someone's usage or to the devices that count.
 */
export function refreshPublicUsage(database: Connection, userId: string, days?: Set<string>): void {
  const profile = database.select().from(publicProfiles).where(eq(publicProfiles.userId, userId)).get();
  if (!profile) return;
  if (!days) {
    // Someone's choices changed. New uploads can wait until the sums are due again.
    forgetPublicUsage();
    database.delete(publicDailyUsage).where(eq(publicDailyUsage.userId, userId)).run();
    insert(database, countPublicUsage(database, userId));
    return;
  }
  database
    .delete(publicDailyUsage)
    .where(and(eq(publicDailyUsage.userId, userId), inArray(publicDailyUsage.day, [...days])))
    .run();
  for (const day of days) insert(database, countPublicUsage(database, userId, day));
}

function insert(database: Connection, rows: DailyUsage[]): void {
  for (const row of rows) database.insert(publicDailyUsage).values(row).run();
}

function countPublicUsage(database: Connection, userId: string, day?: string): DailyUsage[] {
  const start = day === undefined ? undefined : new Date(day);
  const rows = database
    .select({
      hour: usageBuckets.hour,
      model: usageBuckets.model,
      speed: usageBuckets.speed,
      inputTokens: total(usageBuckets.inputTokens),
      outputTokens: total(usageBuckets.outputTokens),
      cacheReadTokens: total(usageBuckets.cacheReadTokens),
      cacheWrite5mTokens: total(usageBuckets.cacheWrite5mTokens),
      cacheWrite1hTokens: total(usageBuckets.cacheWrite1hTokens),
      webSearchCount: total(usageBuckets.webSearchCount),
      responseCount: total(usageBuckets.responseCount),
    })
    .from(usageBuckets)
    .innerJoin(
      publicDevices,
      and(eq(publicDevices.deviceId, usageBuckets.deviceId), eq(publicDevices.userId, usageBuckets.userId)),
    )
    .where(
      and(
        eq(usageBuckets.userId, userId),
        // As in groups, the hour in which someone agreed is left out, because it also holds usage from before.
        gte(usageBuckets.hour, publicDevices.sharedSince),
        start && gte(usageBuckets.hour, start),
        start && lt(usageBuckets.hour, new Date(start.getTime() + DAY_IN_MILLISECONDS)),
      ),
    )
    .groupBy(usageBuckets.hour, usageBuckets.model, usageBuckets.speed)
    .all();

  const daily = new Map<string, DailyUsage>();
  for (const hour of Map.groupBy(rows, (row) => row.hour.getTime()).values()) {
    // Hours that cannot be right never count in public.
    if (findProblem(addUp(hour))) continue;
    for (const { hour: startOfHour, model, speed, ...counts } of hour) {
      const dayOfHour = startOfHour.toISOString().slice(0, 10);
      const key = JSON.stringify([dayOfHour, model, speed]);
      const known = daily.get(key);
      daily.set(key, { userId, day: dayOfHour, model, speed, ...(known ? addUp([known, counts]) : counts) });
    }
  }
  return [...daily.values()];
}

type Counts = Omit<DailyUsage, "userId" | "day" | "model" | "speed">;

function addUp(rows: Counts[]): Counts {
  const totals: Counts = {
    inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWrite5mTokens: 0, cacheWrite1hTokens: 0,
    webSearchCount: 0, responseCount: 0,
  };
  for (const row of rows) {
    for (const name of Object.keys(totals) as (keyof Counts)[]) totals[name] += row[name];
  }
  return totals;
}
