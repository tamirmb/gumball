import { index, integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { user } from "./auth-schema.js";

export * from "./auth-schema.js";

export const devices = sqliteTable(
  "devices",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    collectorVersion: text("collector_version"),
    lastSyncAt: integer("last_sync_at", { mode: "timestamp_ms" }),
    revokedAt: integer("revoked_at", { mode: "timestamp_ms" }),
  },
  (table) => [index("devices_user_id_idx").on(table.userId)],
);

export const usageBuckets = sqliteTable(
  "usage_buckets",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** Start of the UTC hour. */
    hour: integer("hour", { mode: "timestamp_ms" }).notNull(),
    sessionId: text("session_id").notNull(),
    model: text("model").notNull(),
    entrypoint: text("entrypoint").notNull(),
    speed: text("speed").notNull(),
    /** The device that uploaded this most recently. Not part of the key. */
    deviceId: text("device_id")
      .notNull()
      .references(() => devices.id, { onDelete: "cascade" }),
    /** Where the numbers came from, for example "claude-code-log". */
    source: text("source").notNull(),
    parserVersion: integer("parser_version").notNull(),
    inputTokens: integer("input_tokens").notNull(),
    outputTokens: integer("output_tokens").notNull(),
    thinkingTokens: integer("thinking_tokens").notNull(),
    cacheReadTokens: integer("cache_read_tokens").notNull(),
    cacheWrite5mTokens: integer("cache_write_5m_tokens").notNull(),
    cacheWrite1hTokens: integer("cache_write_1h_tokens").notNull(),
    responseCount: integer("response_count").notNull(),
    webSearchCount: integer("web_search_count").notNull(),
    webFetchCount: integer("web_fetch_count").notNull(),
  },
  (table) => [
    // Starts with user and hour, so it also serves reports over a time range.
    primaryKey({
      columns: [table.userId, table.hour, table.sessionId, table.model, table.entrypoint, table.speed],
    }),
    index("usage_buckets_device_id_idx").on(table.deviceId),
  ],
);
