// The public leaderboard: who joined, what they chose to count, and the ranking
// anyone can see. It never touches orgs, and only PublicRank ever becomes public.
import {
  totalTokens,
  type PublicLeaderboard,
  type PublicPeriod,
  type PublicProfile,
  type PublicRank,
  type PublicStart,
} from "@gumball/shared";
import { and, eq, gte, isNotNull, isNull, sql, sum } from "drizzle-orm";
import type { SQLiteColumn } from "drizzle-orm/sqlite-core";
import type { AppDatabase } from "./db/database.js";
import { devices, publicDailyUsage, publicDevices, publicProfiles } from "./db/schema.js";
import { sharedSince } from "./devices.js";
import { notFound, RequestError } from "./errors.js";
import { startOfPeriod } from "./periods.js";
import { costOf } from "./pricing.js";
import { refreshPublicUsage } from "./publicUsage.js";

const PEOPLE_PER_PAGE = 50;

/** Handles that could pass for the people running the site, or for the page itself. */
const RESERVED_HANDLES = new Set([
  "admin", "administrator", "anonymous", "anthropic", "claude", "gumball", "moderator", "official", "root",
  "staff", "support", "system", "you",
]);

// ---- The ranking

export function listPublicLeaderboard(
  database: AppDatabase,
  query: { period: PublicPeriod; page: number },
  viewerId?: string,
): PublicLeaderboard {
  const ranking = rankEveryone(database, query.period);
  const publish = ({ userId, ...row }: (typeof ranking)[number]): PublicRank => ({ ...row, isMe: userId === viewerId });
  const pageCount = Math.max(1, Math.ceil(ranking.length / PEOPLE_PER_PAGE));
  const page = Math.min(query.page, pageCount);
  const mine = viewerId === undefined ? undefined : ranking.find(({ userId }) => userId === viewerId);
  return {
    rows: ranking.slice((page - 1) * PEOPLE_PER_PAGE, page * PEOPLE_PER_PAGE).map(publish),
    page,
    pageCount,
    me: mine ? publish(mine) : null,
  };
}

function rankEveryone(database: AppDatabase, period: PublicPeriod) {
  const firstDay = startOfPeriod(period, "UTC", new Date())?.toISOString().slice(0, 10);
  const isInPeriod = firstDay === undefined ? undefined : gte(publicDailyUsage.day, firstDay);
  const total = (column: SQLiteColumn) => sum(column).mapWith(Number);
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
  const handles = new Map(
    database
      .select({ userId: publicProfiles.userId, handle: publicProfiles.handle })
      .from(publicProfiles)
      .where(and(isNull(publicProfiles.hiddenAt), isNotNull(publicProfiles.joinedAt)))
      .all()
      .map(({ userId, handle }) => [userId, handle]),
  );

  const people = [...Map.groupBy(usage, ({ userId }) => userId)].flatMap(([userId, rows]) => {
    const handle = handles.get(userId);
    const tokens = rows.reduce((count, row) => count + totalTokens(row), 0);
    if (handle === undefined || tokens === 0) return [];
    const costs = rows.map(costOf).filter((cost) => cost !== undefined);
    const cost = costs.length > 0 ? costs.reduce((all, one) => all + one, 0) : null;
    return [{ userId, handle, cost, tokens, activeDays: activeDays.get(userId) ?? 0 }];
  });
  type Person = (typeof people)[number];
  const compare = (left: Person, right: Person) => (right.cost ?? 0) - (left.cost ?? 0) || right.tokens - left.tokens;
  // The handle only keeps the order stable between pages. Equal usage shares a rank.
  people.sort((left, right) => compare(left, right) || (left.handle < right.handle ? -1 : 1));
  let rank = 0;
  return people.map((person, index) => {
    if (index === 0 || compare(people[index - 1]!, person) !== 0) rank = index + 1;
    return { rank, ...person };
  });
}

// ---- Joining, choosing and leaving

function findProfile(database: AppDatabase, userId: string) {
  return database.select().from(publicProfiles).where(eq(publicProfiles.userId, userId)).get();
}

function listPublicDevices(database: AppDatabase, userId: string) {
  return database
    .select({ deviceId: publicDevices.deviceId, sharedSince: publicDevices.sharedSince })
    .from(publicDevices)
    .where(eq(publicDevices.userId, userId))
    .all();
}

/** Null for someone who has nothing to do with the public leaderboard. */
export function describePublicProfile(database: AppDatabase, userId: string): PublicProfile | null {
  const profile = findProfile(database, userId);
  if (!profile) return null;
  return {
    handle: profile.handle,
    isJoined: profile.joinedAt !== null,
    isHidden: profile.hiddenAt !== null,
    devices: listPublicDevices(database, userId).map((device) => ({
      deviceId: device.deviceId,
      sharedSince: device.sharedSince.toISOString(),
    })),
  };
}

export function exportPublicProfile(database: AppDatabase, userId: string) {
  const profile = findProfile(database, userId);
  if (!profile) return null;
  const { handle, joinedAt, hiddenAt } = profile;
  return { handle, joinedAt, hiddenAt, devices: listPublicDevices(database, userId) };
}

/** Joins, or replaces the choices of someone who already has. Devices left out stop counting. */
export function savePublicProfile(
  database: AppDatabase,
  userId: string,
  input: { handle: string; devices: { id: string; start: PublicStart }[] },
): void {
  database.transaction((transaction) => {
    const holder = transaction.select().from(publicProfiles).where(eq(publicProfiles.handle, input.handle)).get();
    if (RESERVED_HANDLES.has(input.handle) || (holder && holder.userId !== userId)) {
      throw new RequestError(409, "handle_taken");
    }
    const linked = transaction
      .select({ id: devices.id })
      .from(devices)
      .where(and(eq(devices.userId, userId), isNull(devices.revokedAt)))
      .all();
    const counted = new Map(
      transaction
        .select()
        .from(publicDevices)
        .where(eq(publicDevices.userId, userId))
        .all()
        .map((device) => [device.deviceId, device.sharedSince]),
    );
    const chosen = new Map(
      input.devices.map(({ id, start }) => {
        // As in groups, a device that was unlinked can stay, but not be added.
        const since = start === "unchanged" ? counted.get(id) : sharedSince(start === "30days");
        if (!since || (start !== "unchanged" && !linked.some((device) => device.id === id))) throw notFound();
        return [id, since] as const;
      }),
    );

    const now = new Date();
    transaction
      .insert(publicProfiles)
      .values({ userId, handle: input.handle, joinedAt: now })
      // Whether someone is hidden is not theirs to change, so it is never part of this.
      .onConflictDoUpdate({
        target: publicProfiles.userId,
        set: { handle: input.handle, joinedAt: sql`coalesce(${publicProfiles.joinedAt}, ${now.getTime()})` },
      })
      .run();
    transaction.delete(publicDevices).where(eq(publicDevices.userId, userId)).run();
    for (const [deviceId, since] of chosen) {
      transaction.insert(publicDevices).values({ deviceId, userId, sharedSince: since }).run();
    }
    refreshPublicUsage(transaction, userId);
  });
}

/** Someone hidden stays known, or leaving and joining again would undo it. */
export function leavePublicLeaderboard(database: AppDatabase, userId: string): void {
  database.transaction((transaction) => {
    transaction
      .delete(publicProfiles)
      .where(and(eq(publicProfiles.userId, userId), isNull(publicProfiles.hiddenAt)))
      .run();
    // Without a profile left, foreign keys have already removed the rest.
    transaction.update(publicProfiles).set({ joinedAt: null }).where(eq(publicProfiles.userId, userId)).run();
    transaction.delete(publicDevices).where(eq(publicDevices.userId, userId)).run();
    transaction.delete(publicDailyUsage).where(eq(publicDailyUsage.userId, userId)).run();
  });
}

// ---- Moderation, only for the command in moderate.ts

/** Returns false when nobody has this handle. */
export function setHidden(database: AppDatabase, handle: string, isHidden: boolean): boolean {
  const isKnown = eq(publicProfiles.handle, handle.toLowerCase());
  const result = database.update(publicProfiles).set({ hiddenAt: isHidden ? new Date() : null }).where(isKnown).run();
  // Someone who left while hidden was only remembered because of that.
  if (!isHidden) database.delete(publicProfiles).where(and(isKnown, isNull(publicProfiles.joinedAt))).run();
  return result.changes === 1;
}

export function listHandles(database: AppDatabase) {
  return database
    .select({ handle: publicProfiles.handle, joinedAt: publicProfiles.joinedAt, hiddenAt: publicProfiles.hiddenAt })
    .from(publicProfiles)
    .orderBy(publicProfiles.handle)
    .all();
}
