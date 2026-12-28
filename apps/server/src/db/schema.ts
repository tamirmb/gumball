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

/**
 * Departments and teams. Each org has one root group, the only one without a
 * parent. Everyone in the org belongs to it, so its members are never stored.
 */
export const groups = sqliteTable(
  "groups",
  {
    id: text("id").primaryKey(),
    orgId: text("org_id")
      .notNull()
      .references(() => orgs.id, { onDelete: "cascade" }),
    parentId: text("parent_id"),
    name: text("name").notNull(),
    allowSelfJoin: integer("allow_self_join", { mode: "boolean" }).notNull().default(false),
    /** Hides names on the leaderboard from members here and in every group below. Managers still see them. */
    anonymizesPeople: integer("anonymizes_people", { mode: "boolean" }).notNull().default(false),
  },
  (table) => [
    uniqueIndex("groups_org_id_id_idx").on(table.orgId, table.id),
    uniqueIndex("groups_one_root_idx").on(table.orgId).where(sql`parent_id IS NULL`),
    // Including the org in the key makes a parent from another org impossible.
    foreignKey({ columns: [table.orgId, table.parentId], foreignColumns: [table.orgId, table.id] }),
  ],
);

export const groupMembers = sqliteTable(
  "group_members",
  {
    orgId: text("org_id").notNull(),
    groupId: text("group_id").notNull(),
    userId: text("user_id").notNull(),
    role: text("role", { enum: ["admin", "member"] }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.groupId, table.userId] }),
    index("group_members_org_id_user_id_idx").on(table.orgId, table.userId),
    // Leaving the org also removes the person from all of its groups.
    foreignKey({
      columns: [table.orgId, table.userId],
      foreignColumns: [orgMembers.orgId, orgMembers.userId],
    }).onDelete("cascade"),
    foreignKey({
      columns: [table.orgId, table.groupId],
      foreignColumns: [groups.orgId, groups.id],
    }).onDelete("cascade"),
  ],
);

export const invites = sqliteTable(
  "invites",
  {
    id: text("id").primaryKey(),
    orgId: text("org_id").notNull(),
    /** The root group for an invite to the org as a whole. */
    groupId: text("group_id").notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    remainingUses: integer("remaining_uses").notNull(),
  },
  (table) => [
    index("invites_org_id_group_id_idx").on(table.orgId, table.groupId),
    foreignKey({
      columns: [table.orgId, table.groupId],
      foreignColumns: [groups.orgId, groups.id],
    }).onDelete("cascade"),
  ],
);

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
