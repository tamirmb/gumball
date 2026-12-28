// What a group page is showing. It lives in the address, so a view can be linked
// to and stays the same when moving between groups.
import { PERIODS, type Period } from "@tokencount/shared";

const TABS = ["leaderboard", "overview", "people", "settings"] as const;
const METRICS = ["cost", "tokens"] as const;
const RANKINGS = ["people", "subgroups"] as const;

export type Tab = (typeof TABS)[number];
export type Metric = (typeof METRICS)[number];
export type Ranking = (typeof RANKINGS)[number];

/** Anything left out has its default value. */
export interface GroupView {
  tab?: Tab;
  period?: Period;
  metric?: Metric;
  rank?: Ranking;
  /** The first and last day of a custom range, which replaces the period. */
  from?: string;
  to?: string;
  model?: string;
  app?: string;
}

export const DEFAULT_VIEW: Required<Pick<GroupView, "tab" | "period" | "metric" | "rank">> = {
  tab: "leaderboard", period: "30days", metric: "cost", rank: "people",
};

export const PERIOD_NAMES: Record<Period, string> = {
  today: "Today",
  week: "This week",
  month: "This month",
  "30days": "Last 30 days",
  all: "All time",
};

function pick<Value extends string>(options: readonly Value[], value: unknown, fallback: Value): Value | undefined {
  const found = options.find((option) => option === value);
  return found === fallback ? undefined : found;
}

const readText = (value: unknown) => (typeof value === "string" && value !== "" ? value : undefined);
const isDay = (value: unknown): value is string => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);

export function readView(search: Record<string, unknown>): GroupView {
  const { from, to } = search;
  return {
    ...(isDay(from) && isDay(to) && from <= to && { from, to }),
    model: readText(search.model),
    app: readText(search.app),
    tab: pick(TABS, search.tab, DEFAULT_VIEW.tab),
    period: pick(PERIODS, search.period, DEFAULT_VIEW.period),
    metric: pick(METRICS, search.metric, DEFAULT_VIEW.metric),
    rank: pick(RANKINGS, search.rank, DEFAULT_VIEW.rank),
  };
}

/** The part of the view that decides which usage to load, as the server expects it. */
export function usageQuery({ from, to, period, model, app }: GroupView): string {
  const range: Record<string, string> = from && to ? { from, to } : { period: period ?? DEFAULT_VIEW.period };
  return new URLSearchParams({ ...range, ...(model && { model }), ...(app && { app }) }).toString();
}
