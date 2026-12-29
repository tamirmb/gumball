import { sql } from "drizzle-orm";
import {
  foreignKey,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { deviceCode, user } from "./auth-schema.js";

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

export const orgs = sqliteTable("orgs", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  /** Stands in for the ID in links, in lower case. */
  address: text("address").unique(),
  /** People signed in with this Google Workspace domain may join without an invite. */
  allowedDomain: text("allowed_domain"),
  /** Decides when days, weeks and months begin on leaderboards. */
  timezone: text("timezone").notNull().default("UTC"),
  /** When off, only managers see each person's usage. */
  showsIndividuals: integer("shows_individuals", { mode: "boolean" }).notNull().default(true),
  /** Members see "Anonymous" instead of other people's names on the leaderboard. Managers still see them. */
  anonymizesPeople: integer("anonymizes_people", { mode: "boolean" }).notNull().default(false),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
});

export const orgMembers = sqliteTable(
  "org_members",
  {
    orgId: text("org_id")
      .notNull()
      .references(() => orgs.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    role: text("role", { enum: ["owner", "admin", "member"] }).notNull(),
    joinedAt: integer("joined_at", { mode: "timestamp_ms" }).notNull(),
    /** Shown on leaderboards instead of the real name, except to managers. */
    nickname: text("nickname"),
  },
  (table) => [
    primaryKey({ columns: [table.orgId, table.userId] }),
    index("org_members_user_id_idx").on(table.userId),
  ],
);

/** At most one per org. A new code replaces the old one, which then never works again. */
export const inviteCodes = sqliteTable("invite_codes", {
  orgId: text("org_id")
    .primaryKey()
    .references(() => orgs.id, { onDelete: "cascade" }),
  /** Readable, so managers can look it up again. In upper case, without the dash. */
  code: text("code").notNull().unique(),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
});

/** The owner's consent for one org to see one device's usage. */
export const deviceShares = sqliteTable(
  "device_shares",
  {
    deviceId: text("device_id")
      .notNull()
      .references(() => devices.id, { onDelete: "cascade" }),
    orgId: text("org_id").notNull(),
    userId: text("user_id").notNull(),
    /** Usage before this moment stays private. */
    sharedSince: integer("shared_since", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.deviceId, table.orgId] }),
    index("device_shares_org_id_user_id_idx").on(table.orgId, table.userId),
    // Leaving the org also ends its access to the person's usage.
    foreignKey({
      columns: [table.orgId, table.userId],
      foreignColumns: [orgMembers.orgId, orgMembers.userId],
    }).onDelete("cascade"),
  ],
);

/** Sharing choices made while approving a login, until the collector picks it up. */
export const pendingDeviceShares = sqliteTable(
  "pending_device_shares",
  {
    deviceCodeId: text("device_code_id")
      .notNull()
      .references(() => deviceCode.id, { onDelete: "cascade" }),
    orgId: text("org_id")
      .notNull()
      .references(() => orgs.id, { onDelete: "cascade" }),
    sharedSince: integer("shared_since", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.deviceCodeId, table.orgId] })],
);

/** People on the public leaderboard, which has nothing to do with orgs. */
export const publicProfiles = sqliteTable("public_profiles", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  /** The only thing that identifies someone in public, in lower case. */
  handle: text("handle").notNull().unique(),
  /** Null after leaving. Only hidden people keep a row then, so that rejoining does not unhide them. */
  joinedAt: integer("joined_at", { mode: "timestamp_ms" }),
  /** Set by the moderation command. */
  hiddenAt: integer("hidden_at", { mode: "timestamp_ms" }),
});

/** The devices someone chose to count on the public leaderboard. */
export const publicDevices = sqliteTable(
  "public_devices",
  {
    deviceId: text("device_id")
      .primaryKey()
      .references(() => devices.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => publicProfiles.userId, { onDelete: "cascade" }),
    /** Usage before this moment stays private. */
    sharedSince: integer("shared_since", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [index("public_devices_user_id_idx").on(table.userId)],
);

/**
 * What counts publicly, per UTC day. Always derived from usage_buckets, so that
 * showing the leaderboard never has to read those. Holds no prices.
 */
export const publicDailyUsage = sqliteTable(
  "public_daily_usage",
  {
    userId: text("user_id")
      .notNull()
      .references(() => publicProfiles.userId, { onDelete: "cascade" }),
    /** "YYYY-MM-DD" */
    day: text("day").notNull(),
    model: text("model").notNull(),
    speed: text("speed").notNull(),
    inputTokens: integer("input_tokens").notNull(),
    outputTokens: integer("output_tokens").notNull(),
    cacheReadTokens: integer("cache_read_tokens").notNull(),
    cacheWrite5mTokens: integer("cache_write_5m_tokens").notNull(),
    cacheWrite1hTokens: integer("cache_write_1h_tokens").notNull(),
    webSearchCount: integer("web_search_count").notNull(),
    responseCount: integer("response_count").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.day, table.model, table.speed] }),
    index("public_daily_usage_day_idx").on(table.day),
  ],
);
