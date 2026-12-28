import { expect, test } from "vitest";
import { createTrend, rangeOfDays, startOfDay, startOfPeriod } from "../src/periods.js";

const newYork = "America/New_York";
const iso = (date: Date | undefined) => date?.toISOString().slice(0, 16);

test("days start at local midnight, also around daylight saving changes", () => {
  // New York moves its clocks at 02:00 on 2026-03-08 and 2026-11-01.
  expect(iso(startOfDay("2026-03-08", newYork))).toBe("2026-03-08T05:00");
  expect(iso(startOfDay("2026-03-09", newYork))).toBe("2026-03-09T04:00");
  expect(iso(startOfDay("2026-11-01", newYork))).toBe("2026-11-01T04:00");
  expect(iso(startOfDay("2026-11-02", newYork))).toBe("2026-11-02T05:00");
  expect(iso(startOfDay("2026-06-01", "Pacific/Kiritimati"))).toBe("2026-05-31T10:00");
  expect(iso(startOfDay("2026-06-01", "Pacific/Pago_Pago"))).toBe("2026-06-01T11:00");
});

test("periods follow the group's calendar, not UTC", () => {
  // Still Sunday 28 February in New York.
  const now = new Date("2027-03-01T03:30:00Z");
  expect(iso(startOfPeriod("today", newYork, now))).toBe("2027-02-28T05:00");
  expect(iso(startOfPeriod("week", newYork, now))).toBe("2027-02-22T05:00");
  expect(iso(startOfPeriod("month", newYork, now))).toBe("2027-02-01T05:00");
  expect(iso(startOfPeriod("30days", newYork, now))).toBe("2027-01-30T05:00");
  expect(startOfPeriod("all", newYork, now)).toBeUndefined();
  expect(iso(startOfPeriod("month", "UTC", now))).toBe("2027-03-01T00:00");
  expect(iso(startOfPeriod("week", "UTC", now))).toBe("2027-03-01T00:00");
});

test("a range includes both its first and its last day", () => {
  const { start, end } = rangeOfDays("2026-10-31", "2026-11-01", newYork);
  expect([iso(start), iso(end)]).toEqual(["2026-10-31T04:00", "2026-11-02T05:00"]);
});

test("trends list every step once, including days with 23 or 25 hours", () => {
  const trend = (start: string, now: string, isSingleDay = false) =>
    createTrend(isSingleDay, new Date(start), new Date(now), newYork);
  expect(trend("2026-10-31T04:00:00Z", "2026-11-02T06:00:00Z").steps).toEqual(["2026-10-31", "2026-11-01", "2026-11-02"]);
  expect(trend("2026-03-07T05:00:00Z", "2026-03-09T05:00:00Z").steps).toEqual(["2026-03-07", "2026-03-08", "2026-03-09"]);
  // 02:00 does not exist on the short day, and 01:00 happens twice on the long one.
  expect(trend("2026-03-08T05:00:00Z", "2026-03-09T03:59:00Z", true).steps).toHaveLength(23);
  expect(trend("2026-11-01T04:00:00Z", "2026-11-02T04:59:00Z", true).steps).toHaveLength(24);
  expect(trend("2026-01-15T05:00:00Z", "2026-06-02T05:00:00Z")).toMatchObject({
    unit: "month", steps: ["2026-01", "2026-02", "2026-03", "2026-04", "2026-05", "2026-06"],
  });
});
