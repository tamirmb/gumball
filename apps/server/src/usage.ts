import type { HourlyUsage, UploadResult, UsageUpload } from "@gumball/shared";
import { and, count, eq, gte, sql, sum } from "drizzle-orm";
import type { SQLiteColumn } from "drizzle-orm/sqlite-core";
import type { AppDatabase } from "./db/database.js";
import { devices, usageBuckets } from "./db/schema.js";
import { findReasonToRefuse } from "./unusualUsage.js";
import { refreshPublicUsage } from "./publicUsage.js";

/** Claude Code did not exist before this, so anything earlier is a mistake. */
const EARLIEST_HOUR = Date.parse("2025-01-01T00:00:00Z");
/**
 * Per account. Ten sessions running day and night with two models add 480 rows a
 * day, so this lasts such a person more than a year, and most people for decades.
 * A row takes a few hundred bytes, so one account cannot fill the disk.
 */
const MOST_STORED_ROWS = 200_000;
const CLOCK_SKEW_ALLOWANCE_IN_MILLISECONDS = 5 * 60_000;

/**
 * Within one parser version, transcripts only grow, so a smaller count means
 * missing data and the larger one wins. A newer parser corrects older counts.
 */
function mergedCount(column: SQLiteColumn) {
  const incoming = sql.raw(`excluded."${column.name}"`);
  return sql`CASE WHEN excluded."parser_version" > ${usageBuckets.parserVersion}
    THEN ${incoming} ELSE max(${column}, ${incoming}) END`;
}

export function storeUsage(
  database: AppDatabase,
  device: { id: string; userId: string },
  upload: UsageUpload,
  mostRows = MOST_STORED_ROWS,
): UploadResult {
  const latestHour = Date.now() + CLOCK_SKEW_ALLOWANCE_IN_MILLISECONDS;
  const rejected: UploadResult["rejected"] = [];
  database.transaction((transaction) => {
    let storedRows = transaction
      .select({ value: count() })
      .from(usageBuckets)
      .where(eq(usageBuckets.userId, device.userId))
      .get()!.value;
    // Telling new rows from known ones takes a query each, so only do it when it matters.
    const isNearlyFull = storedRows + upload.buckets.length > mostRows;
    const isStored = (bucket: UsageUpload["buckets"][number], hour: Date) =>
      transaction
        .select({ hour: usageBuckets.hour })
        .from(usageBuckets)
        .where(
          and(
            eq(usageBuckets.userId, device.userId),
            eq(usageBuckets.hour, hour),
            eq(usageBuckets.sessionId, bucket.sessionId),
            eq(usageBuckets.model, bucket.model),
            eq(usageBuckets.entrypoint, bucket.entrypoint),
            eq(usageBuckets.speed, bucket.speed),
          ),
        )
        .get() !== undefined;
    upload.buckets.forEach((bucket, index) => {
      const hour = new Date(bucket.hour);
      if (hour.getTime() > latestHour) {
        rejected.push({ index, reason: "hour_in_future" });
        return;
      }
      if (hour.getTime() < EARLIEST_HOUR) {
        rejected.push({ index, reason: "hour_too_old" });
        return;
      }
      const problem = findReasonToRefuse(bucket);
      if (problem) {
        rejected.push({ index, reason: problem });
        return;
      }
      if (isNearlyFull && !isStored(bucket, hour)) {
        if (storedRows >= mostRows) {
          rejected.push({ index, reason: "account_full" });
          return;
        }
        storedRows += 1;
      }
      transaction
        .insert(usageBuckets)
        .values({
          ...bucket,
          hour,
          userId: device.userId,
          deviceId: device.id,
          source: "claude-code-log",
          parserVersion: upload.parserVersion,
        })
        .onConflictDoUpdate({
          target: [
            usageBuckets.userId,
            usageBuckets.hour,
            usageBuckets.sessionId,
            usageBuckets.model,
            usageBuckets.entrypoint,
            usageBuckets.speed,
          ],
          set: {
            deviceId: device.id,
            parserVersion: upload.parserVersion,
            inputTokens: mergedCount(usageBuckets.inputTokens),
            outputTokens: mergedCount(usageBuckets.outputTokens),
            thinkingTokens: mergedCount(usageBuckets.thinkingTokens),
            cacheReadTokens: mergedCount(usageBuckets.cacheReadTokens),
            cacheWrite5mTokens: mergedCount(usageBuckets.cacheWrite5mTokens),
            cacheWrite1hTokens: mergedCount(usageBuckets.cacheWrite1hTokens),
            responseCount: mergedCount(usageBuckets.responseCount),
            webSearchCount: mergedCount(usageBuckets.webSearchCount),
            webFetchCount: mergedCount(usageBuckets.webFetchCount),
          },
          setWhere: sql`excluded."parser_version" >= ${usageBuckets.parserVersion}`,
        })
        .run();
    });
    refreshPublicUsage(transaction, device.userId, new Set(upload.buckets.map(({ hour }) => hour.slice(0, 10))));
    transaction
      .update(devices)
      .set({ lastSyncAt: new Date(), collectorVersion: upload.collectorVersion })
      .where(eq(devices.id, device.id))
      .run();
  });
  return { accepted: upload.buckets.length - rejected.length, rejected };
}

export function listHourlyUsage(database: AppDatabase, userId: string, since: Date): HourlyUsage[] {
  const total = (column: SQLiteColumn) => sum(column).mapWith(Number);
  return database
    .select({
      hour: usageBuckets.hour,
      model: usageBuckets.model,
      entrypoint: usageBuckets.entrypoint,
      speed: usageBuckets.speed,
      inputTokens: total(usageBuckets.inputTokens),
      outputTokens: total(usageBuckets.outputTokens),
      cacheReadTokens: total(usageBuckets.cacheReadTokens),
      cacheWrite5mTokens: total(usageBuckets.cacheWrite5mTokens),
      cacheWrite1hTokens: total(usageBuckets.cacheWrite1hTokens),
      responseCount: total(usageBuckets.responseCount),
    })
    .from(usageBuckets)
    .where(and(eq(usageBuckets.userId, userId), gte(usageBuckets.hour, since)))
    .groupBy(usageBuckets.hour, usageBuckets.model, usageBuckets.entrypoint, usageBuckets.speed)
    .orderBy(usageBuckets.hour)
    .all()
    .map((row) => ({ ...row, hour: row.hour.toISOString() }));
}
