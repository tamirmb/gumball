// The numbers behind a group's leaderboard and overview.
import { totalTokens, type GroupUsage, type Period, type SubgroupUsage, type UsageTotals } from "@tokencount/shared";
import { and, countDistinct, eq, gt, gte, inArray, sum } from "drizzle-orm";
import type { SQLiteColumn } from "drizzle-orm/sqlite-core";
import { loadGroupPeople, type Access } from "./access.js";
import type { AppDatabase } from "./db/database.js";
import { deviceShares, orgMembers, orgs, usageBuckets, user } from "./db/schema.js";
import { createTrend, localDay, startOfPeriod } from "./periods.js";
import { costOf, type PricedUsage } from "./pricing.js";

/** With individuals hidden, totals for fewer people than this would reveal someone's usage. */
const SMALLEST_VISIBLE_CROWD = 3;

type UsageRow = PricedUsage & { responseCount: number };

const total = (column: SQLiteColumn) => sum(column).mapWith(Number);
const counts = {
  model: usageBuckets.model,
  speed: usageBuckets.speed,
  inputTokens: total(usageBuckets.inputTokens),
  outputTokens: total(usageBuckets.outputTokens),
  cacheReadTokens: total(usageBuckets.cacheReadTokens),
  cacheWrite5mTokens: total(usageBuckets.cacheWrite5mTokens),
  cacheWrite1hTokens: total(usageBuckets.cacheWrite1hTokens),
  webSearchCount: total(usageBuckets.webSearchCount),
  responseCount: total(usageBuckets.responseCount),
};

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

export function describeGroupUsage(database: AppDatabase, access: Access, groupId: string, period: Period): GroupUsage {
  const now = new Date();
  const group = access.group(groupId);
  const canManage = access.canManage(groupId);
  const { timezone, showsIndividuals } = database.select().from(orgs).where(eq(orgs.id, access.orgId)).get()!;
  const peopleIn = loadGroupPeople(database, access);
  const people = peopleIn(group);
  const start = startOfPeriod(period, timezone, now);

  // Only hours that began after the person agreed to share. The hour in which they
  // agreed is left out, because it also holds usage from before.
  const isShared = and(eq(deviceShares.deviceId, usageBuckets.deviceId), eq(deviceShares.userId, usageBuckets.userId));
  const isIncluded = and(
    eq(deviceShares.orgId, access.orgId),
    inArray(usageBuckets.userId, [...people]),
    gte(usageBuckets.hour, deviceShares.sharedSince),
    start && gte(usageBuckets.hour, start),
  );
  const byPerson = database
    .select({ userId: usageBuckets.userId, ...counts })
    .from(usageBuckets).innerJoin(deviceShares, isShared).where(isIncluded)
    .groupBy(usageBuckets.userId, usageBuckets.model, usageBuckets.speed)
    .all();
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

  const activeDays = new Map<string, Set<string>>();
  for (const { userId, hour } of activeHours) {
    const days = activeDays.get(userId) ?? new Set();
    activeDays.set(userId, days.add(localDay(hour, timezone)));
  }
  const areIndividualsHidden = !showsIndividuals && !canManage;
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

  const summary = summarize(groupId, null, people);
  const trend = createTrend(period, start ?? byHour[0]?.hour ?? now, now, timezone);
  const usageByStep = addUpBy(byHour, ({ hour }) => trend.stepOf(hour));
  const activeByStep = Map.groupBy(activeHours, ({ hour }) => trend.stepOf(hour));
  const isHidden = summary.usage === null;
  return {
    timezone,
    areIndividualsHidden,
    memberCount: people.size,
    sharingPeople: database
      .selectDistinct({ userId: deviceShares.userId })
      .from(deviceShares)
      .where(eq(deviceShares.orgId, access.orgId))
      .all()
      .filter(({ userId }) => people.has(userId)).length,
    activePeople: summary.activePeople,
    sessions: summary.sessions,
    usage: summary.usage,
    people: areIndividualsHidden ? [] : listPeople(),
    subgroups,
    trend: {
      unit: trend.unit,
      points: isHidden
        ? []
        : trend.steps.map((step) => {
            const activePeople = new Set(activeByStep.get(step)?.map(({ userId }) => userId)).size;
            return { step, activePeople, usage: isTooFew(activePeople) ? null : (usageByStep.get(step) ?? addUp([])) };
          }),
    },
    models: isHidden
      ? []
      : named(addUpBy(byPerson, ({ model, speed }) => (speed === "standard" ? model : `${model} (${speed})`))),
    apps: isHidden ? [] : named(addUpBy(byApp, ({ entrypoint }) => entrypoint)),
  };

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
        name: nickname && !canManage && !isMe ? nickname : name,
        nickname: canManage || isMe ? nickname : null,
        isMe,
        activeDays: activeDays.get(userId)?.size ?? 0,
        sessions: sessions.get(userId) ?? 0,
        usage,
      };
    });
  }
}
