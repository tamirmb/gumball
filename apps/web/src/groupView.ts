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
}

export const DEFAULT_VIEW: Required<GroupView> = {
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

export function readView(search: Record<string, unknown>): GroupView {
  return {
    tab: pick(TABS, search.tab, DEFAULT_VIEW.tab),
    period: pick(PERIODS, search.period, DEFAULT_VIEW.period),
    metric: pick(METRICS, search.metric, DEFAULT_VIEW.metric),
    rank: pick(RANKINGS, search.rank, DEFAULT_VIEW.rank),
  };
}
