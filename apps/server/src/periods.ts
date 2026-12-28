// Turns "this week" into hours and days in a group's timezone. Usage is stored per
// UTC hour, and an hour belongs to the local day in which it starts.
import type { Period } from "@tokencount/shared";

const HOUR_IN_MILLISECONDS = 3_600_000;
const DAY_IN_MILLISECONDS = 24 * HOUR_IN_MILLISECONDS;
const LONGEST_DAILY_TREND_IN_DAYS = 92;

export type TrendUnit = "hour" | "day" | "month";

const formatters = new Map<string, Intl.DateTimeFormat>();

/** Returns "YYYY-MM-DD HH" in the given timezone. The sv-SE locale uses this order. */
function localHour(date: Date, timezone: string): string {
  let formatter = formatters.get(timezone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("sv-SE", {
      timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23",
    });
    formatters.set(timezone, formatter);
  }
  return formatter.format(date);
}

export const localDay = (date: Date, timezone: string) => localHour(date, timezone).slice(0, 10);

export function isTimezone(value: string): boolean {
  try {
    new Intl.DateTimeFormat("en", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

function addDays(day: string, count: number): string {
  return new Date(Date.parse(day) + count * DAY_IN_MILLISECONDS).toISOString().slice(0, 10);
}

/** Finds the first UTC hour of a local day. Searching avoids any daylight saving arithmetic. */
export function startOfDay(day: string, timezone: string): Date {
  let hour = Date.parse(day) - 15 * HOUR_IN_MILLISECONDS;
  while (localDay(new Date(hour), timezone) < day) hour += HOUR_IN_MILLISECONDS;
  return new Date(hour);
}

/** Returns undefined for all time. */
export function startOfPeriod(period: Period, timezone: string, now: Date): Date | undefined {
  const today = localDay(now, timezone);
  const daysSinceMonday = (new Date(today).getUTCDay() + 6) % 7;
  switch (period) {
    case "today": return startOfDay(today, timezone);
    case "week": return startOfDay(addDays(today, -daysSinceMonday), timezone);
    case "month": return startOfDay(`${today.slice(0, 7)}-01`, timezone);
    case "30days": return startOfDay(addDays(today, -29), timezone);
    case "all": return undefined;
  }
}

/** Returns when the given days begin and end, for example "2026-12-01" to "2026-12-31". */
export function rangeOfDays(from: string, to: string, timezone: string): { start: Date; end: Date } {
  return { start: startOfDay(from, timezone), end: startOfDay(addDays(to, 1), timezone) };
}

/** Lists every step from the start until the last moment, so that quiet days still show up. */
export function createTrend(isSingleDay: boolean, start: Date, last: Date, timezone: string) {
  const days = (last.getTime() - start.getTime()) / DAY_IN_MILLISECONDS;
  const unit: TrendUnit = isSingleDay ? "hour" : days <= LONGEST_DAILY_TREND_IN_DAYS ? "day" : "month";
  const length = { hour: 13, day: 10, month: 7 }[unit];
  const stepOf = (hour: Date) => localHour(hour, timezone).slice(0, length);
  const steps = new Set<string>();
  for (let hour = start.getTime(); hour <= last.getTime(); hour += HOUR_IN_MILLISECONDS) steps.add(stepOf(new Date(hour)));
  return { unit, steps: [...steps], stepOf };
}
