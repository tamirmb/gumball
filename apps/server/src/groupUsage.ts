// The numbers behind a group's leaderboard and overview.
import { totalTokens, type GroupOverview, type GroupUsage, type SubgroupUsage, type UsageQuery, type UsageTotals } from "@tokencount/shared";
import { and, countDistinct, desc, eq, gt, gte, inArray, lt, sum } from "drizzle-orm";
import type { SQLiteColumn } from "drizzle-orm/sqlite-core";
import { loadGroupPeople, type Access } from "./access.js";
import { formatCsv } from "./csv.js";
import type { AppDatabase } from "./db/database.js";
import { deviceShares, orgMembers, orgs, usageBuckets, user } from "./db/schema.js";
import { createTrend, localDay, rangeOfDays, startOfPeriod } from "./periods.js";
import { costOf, type PricedUsage } from "./pricing.js";
import { findProblem } from "./unusualUsage.js";

/** With individuals hidden, totals for fewer people than this would reveal someone's usage. */
const SMALLEST_VISIBLE_CROWD = 3;

const MOST_UNUSUAL_HOURS = 50;

type UsageRow = PricedUsage & { responseCount: number };

const total = (column: SQLiteColumn) => sum(column).mapWith(Number);
const hourlyCounts = {
  inputTokens: total(usageBuckets.inputTokens),
  outputTokens: total(usageBuckets.outputTokens),
  cacheReadTokens: total(usageBuckets.cacheReadTokens),
  cacheWrite5mTokens: total(usageBuckets.cacheWrite5mTokens),
  cacheWrite1hTokens: total(usageBuckets.cacheWrite1hTokens),
  webSearchCount: total(usageBuckets.webSearchCount),
  responseCount: total(usageBuckets.responseCount),
};
const counts = { model: usageBuckets.model, speed: usageBuckets.speed, ...hourlyCounts };

function addUp(rows: UsageRow[]): UsageTotals {
  const totals: UsageTotals = {
    cost: 0, unpricedTokens: 0, tokens: 0, inputTokens: 0, outputTokens: 0,
    cacheReadTokens: 0, cacheWriteTokens: 0, responses: 0,
  };
  for (const row of rows) {
    const tokens = totalTokens(row);
    const cost = costOf(row);
    if (cost === undefined) totals.unpricedTokens += tokens;
    else totals.cost += cost;
    totals.tokens += tokens;
    totals.inputTokens += row.inputTokens;
    totals.outputTokens += row.outputTokens;
    totals.cacheReadTokens += row.cacheReadTokens;
    totals.cacheWriteTokens += row.cacheWrite5mTokens + row.cacheWrite1hTokens;
    totals.responses += row.responseCount;
  }
  return totals;
}

function addUpBy<Row extends UsageRow>(rows: Row[], keyOf: (row: Row) => string): Map<string, UsageTotals> {
  return new Map([...Map.groupBy(rows, keyOf)].map(([key, group]) => [key, addUp(group)]));
}

const named = (totals: Map<string, UsageTotals>) =>
  [...totals].map(([name, usage]) => ({ name, usage })).sort((left, right) => right.usage.tokens - left.usage.tokens);

const isShared = and(eq(deviceShares.deviceId, usageBuckets.deviceId), eq(deviceShares.userId, usageBuckets.userId));

/** Decides which stored usage a group may see for a query. Every report must go through this. */
function selectUsage(database: AppDatabase, access: Access, groupId: string, query: UsageQuery) {
  const group = access.group(groupId);
  const { timezone, showsIndividuals } = database.select().from(orgs).where(eq(orgs.id, access.orgId)).get()!;
  const peopleIn = loadGroupPeople(database, access);
  const people = peopleIn(group);
  const { start, end } =
    "period" in query
      ? { start: startOfPeriod(query.period, timezone, new Date()), end: undefined }
      : rangeOfDays(query.from, query.to, timezone);
  // Only hours that began after the person agreed to share. The hour in which they
  // agreed is left out, because it also holds usage from before.
  const isInPeriod = and(
    eq(deviceShares.orgId, access.orgId),
    inArray(usageBuckets.userId, [...people]),
    gte(usageBuckets.hour, deviceShares.sharedSince),
    start && gte(usageBuckets.hour, start),
    end && lt(usageBuckets.hour, end),
  );
  const isIncluded = and(
    isInPeriod,
    query.model === undefined ? undefined : eq(usageBuckets.model, query.model),
    query.app === undefined ? undefined : eq(usageBuckets.entrypoint, query.app),
  );
  return { timezone, showsIndividuals, peopleIn, people, start, end, isInPeriod, isIncluded };
}

/** Whether this group, or any group above it, hides names on its leaderboard. */
function isAnonymized(access: Access, groupId: string): boolean {
  const group = access.group(groupId);
  return group.anonymizesPeople || (group.parentId !== null && isAnonymized(access, group.parentId));
}

export function describeGroupUsage(database: AppDatabase, access: Access, groupId: string, query: UsageQuery): GroupUsage {
  const now = new Date();
  const canManage = access.canManage(groupId);
  const { timezone, showsIndividuals, peopleIn, people, start, end, isInPeriod, isIncluded } = selectUsage(
    database, access, groupId, query,
  );
  const byPerson = database
    .select({ userId: usageBuckets.userId, ...counts })
    .from(usageBuckets).innerJoin(deviceShares, isShared).where(isIncluded)
    .groupBy(usageBuckets.userId, usageBuckets.model, usageBuckets.speed)
    .all();
  const activeHours = database
    .selectDistinct({ userId: usageBuckets.userId, hour: usageBuckets.hour })
    .from(usageBuckets).innerJoin(deviceShares, isShared).where(and(isIncluded, gt(usageBuckets.responseCount, 0)))
    .all();
  const sessions = new Map(
    database
      .select({ userId: usageBuckets.userId, count: countDistinct(usageBuckets.sessionId) })
      .from(usageBuckets).innerJoin(deviceShares, isShared).where(isIncluded)
      .groupBy(usageBuckets.userId)
      .all()
      .map(({ userId, count }) => [userId, count]),
  );

  const available = database
    .selectDistinct({ userId: usageBuckets.userId, model: usageBuckets.model, entrypoint: usageBuckets.entrypoint })
    .from(usageBuckets).innerJoin(deviceShares, isShared).where(isInPeriod)
    .all();

  const activeDays = new Map<string, Set<string>>();
  for (const { userId, hour } of activeHours) {
    const days = activeDays.get(userId) ?? new Set();
    activeDays.set(userId, days.add(localDay(hour, timezone)));
  }
  const areIndividualsHidden = !showsIndividuals && !canManage;
  const arePeopleAnonymous = !canManage && isAnonymized(access, groupId);
  const isTooFew = (active: number) => areIndividualsHidden && active > 0 && active < SMALLEST_VISIBLE_CROWD;

  const summarize = (id: string | null, name: string | null, members: Set<string>): SubgroupUsage => {
    const activePeople = [...members].filter((userId) => activeDays.has(userId)).length;
    const isHidden = isTooFew(activePeople);
    return {
      id,
      name,
      memberCount: members.size,
      activePeople,
      sessions: isHidden ? null : [...members].reduce((count, userId) => count + (sessions.get(userId) ?? 0), 0),
      usage: isHidden ? null : addUp(byPerson.filter(({ userId }) => members.has(userId))),
    };
  };
  const subgroups = access.groups
    .filter(({ parentId }) => parentId === groupId)
    .map((subgroup) => summarize(subgroup.id, subgroup.name, peopleIn(subgroup)));
  if (subgroups.length > 0) {
    const placed = access.groups.filter(({ parentId }) => parentId === groupId).map(peopleIn);
    const remaining = new Set([...people].filter((userId) => !placed.some((members) => members.has(userId))));
    if (remaining.size > 0) subgroups.push(summarize(null, null, remaining));
  }

  const areFiltersHidden = isTooFew(new Set(available.map(({ userId }) => userId)).size);
  const optionsFrom = (names: string[]) => (areFiltersHidden ? [] : [...new Set(names)].sort());
  return {
    timezone,
    areIndividualsHidden,
    arePeopleAnonymous,
    people: areIndividualsHidden ? [] : listPeople(),
    subgroups,
    filters: {
      models: optionsFrom(available.map(({ model }) => model)),
      apps: optionsFrom(available.map(({ entrypoint }) => entrypoint)),
    },
    overview: canManage ? describeOverview() : null,
    unusualHours: canManage ? listUnusualHours() : [],
  };

  /** Totals for the whole group. Only for its managers, so nothing in it needs hiding. */
  function describeOverview(): GroupOverview {
    const byApp = database
      .select({ entrypoint: usageBuckets.entrypoint, ...counts })
      .from(usageBuckets).innerJoin(deviceShares, isShared).where(isIncluded)
      .groupBy(usageBuckets.entrypoint, usageBuckets.model, usageBuckets.speed)
      .all();
    const byHour = database
      .select({ hour: usageBuckets.hour, ...counts })
      .from(usageBuckets).innerJoin(deviceShares, isShared).where(isIncluded)
      .groupBy(usageBuckets.hour, usageBuckets.model, usageBuckets.speed)
      .orderBy(usageBuckets.hour)
      .all();
    const isSingleDay = "period" in query ? query.period === "today" : query.from === query.to;
    const last = end && end < now ? new Date(end.getTime() - 1) : now;
    const trend = createTrend(isSingleDay, start ?? byHour[0]?.hour ?? now, last, timezone);
    const usageByStep = addUpBy(byHour, ({ hour }) => trend.stepOf(hour));
    const activeByStep = Map.groupBy(activeHours, ({ hour }) => trend.stepOf(hour));
    return {
      memberCount: people.size,
      sharingPeople: database
        .selectDistinct({ userId: deviceShares.userId })
        .from(deviceShares)
        .where(eq(deviceShares.orgId, access.orgId))
        .all()
        .filter(({ userId }) => people.has(userId)).length,
      activePeople: [...people].filter((userId) => activeDays.has(userId)).length,
      sessions: [...people].reduce((count, userId) => count + (sessions.get(userId) ?? 0), 0),
      usage: addUp(byPerson),
      trend: {
        unit: trend.unit,
        points: trend.steps.map((step) => ({
          step,
          activePeople: new Set(activeByStep.get(step)?.map(({ userId }) => userId)).size,
          usage: usageByStep.get(step) ?? addUp([]),
        })),
      },
      models: named(addUpBy(byPerson, ({ model, speed }) => (speed === "standard" ? model : `${model} (${speed})`))),
      apps: named(addUpBy(byApp, ({ entrypoint }) => entrypoint)),
    };
  }

  /** Ignores the model and app filters, because they would make the numbers look smaller. */
  function listUnusualHours(): GroupUsage["unusualHours"] {
    return database
      .select({ name: user.name, hour: usageBuckets.hour, ...hourlyCounts })
      .from(usageBuckets).innerJoin(deviceShares, isShared).innerJoin(user, eq(user.id, usageBuckets.userId))
      .where(isInPeriod)
      .groupBy(usageBuckets.userId, usageBuckets.hour)
      .orderBy(desc(usageBuckets.hour))
      .all()
      .flatMap(({ name, hour, ...usage }) => {
        const reason = findProblem(usage);
        return reason
          ? [{ name, hour: hour.toISOString(), reason, tokens: totalTokens(usage), responses: usage.responseCount }]
          : [];
      })
      .slice(0, MOST_UNUSUAL_HOURS);
  }

  function listPeople(): GroupUsage["people"] {
    const names = new Map(
      database
        .select({ userId: user.id, name: user.name, nickname: orgMembers.nickname })
        .from(orgMembers)
        .innerJoin(user, eq(user.id, orgMembers.userId))
        .where(eq(orgMembers.orgId, access.orgId))
        .all()
        .map((person) => [person.userId, person]),
    );
    return [...addUpBy(byPerson, ({ userId }) => userId)].map(([userId, usage]) => {
      const { name, nickname } = names.get(userId)!;
      const isMe = userId === access.userId;
      // No user ID here: it would let anyone look up who is behind a nickname.
      return {
        name: canManage || isMe ? name : arePeopleAnonymous ? "Anonymous" : (nickname ?? name),
        nickname: canManage || isMe ? nickname : null,
        isMe,
        activeDays: activeDays.get(userId)?.size ?? 0,
        sessions: sessions.get(userId) ?? 0,
        usage,
      };
    });
  }
}

/** One line per person, day, model and app. Names people, so it is only for the group's managers. */
export function exportGroupUsage(database: AppDatabase, access: Access, groupId: string, query: UsageQuery): string {
  access.managedGroup(groupId);
  const { timezone, isIncluded } = selectUsage(database, access, groupId, query);
  const rows = database
    .select({ name: user.name, email: user.email, hour: usageBuckets.hour, entrypoint: usageBuckets.entrypoint, ...counts })
    .from(usageBuckets).innerJoin(deviceShares, isShared).innerJoin(user, eq(user.id, usageBuckets.userId))
    .where(isIncluded)
    .groupBy(usageBuckets.userId, usageBuckets.hour, usageBuckets.model, usageBuckets.speed, usageBuckets.entrypoint)
    .orderBy(usageBuckets.hour, user.email)
    .all()
    .map((row) => ({ ...row, day: localDay(row.hour, timezone) }));
  const lines = Map.groupBy(rows, ({ day, email, model, speed, entrypoint }) =>
    JSON.stringify([day, email, model, speed, entrypoint]),
  );
  return formatCsv([
    [
      "Day", "Name", "Email", "Model", "Speed", "App", "Responses", "Input tokens", "Output tokens",
      "Cache read tokens", "Cache write tokens", "Total tokens", "Cost in USD at API prices",
    ],
    ...[...lines.values()].map((line) => {
      const { day, name, email, model, speed, entrypoint } = line[0]!;
      const usage = addUp(line);
      return [
        day, name, email, model, speed, entrypoint, usage.responses, usage.inputTokens, usage.outputTokens,
        usage.cacheReadTokens, usage.cacheWriteTokens, usage.tokens,
        // Left empty rather than 0 when the price is unknown.
        usage.unpricedTokens > 0 ? "" : Number(usage.cost.toFixed(6)),
      ];
    }),
  ]);
}
