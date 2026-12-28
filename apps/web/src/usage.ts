import { totalTokens, type HourlyUsage } from "@tokencount/shared";

export interface UsageRow {
  key: string;
  day: string;
  model: string;
  entrypoint: string;
  responses: number;
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
  total: number;
}

export interface ModelTotal {
  model: string;
  tokens: number;
}

/** Combines UTC hours into days in the viewer's own timezone, newest first. */
export function groupByDay(hours: HourlyUsage[]): UsageRow[] {
  const rows = new Map<string, UsageRow>();
  for (const usage of hours) {
    // The sv-SE locale formats dates as YYYY-MM-DD.
    const day = new Date(usage.hour).toLocaleDateString("sv-SE");
    const model = usage.speed === "standard" ? usage.model : `${usage.model} (${usage.speed})`;
    const key = [day, model, usage.entrypoint].join("|");
    const row = rows.get(key) ?? {
      key, day, model, entrypoint: usage.entrypoint,
      responses: 0, input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0,
    };
    row.responses += usage.responseCount;
    row.input += usage.inputTokens;
    row.output += usage.outputTokens;
    row.cacheRead += usage.cacheReadTokens;
    row.cacheWrite += usage.cacheWrite5mTokens + usage.cacheWrite1hTokens;
    row.total += totalTokens(usage);
    rows.set(key, row);
  }
  return [...rows.values()].sort((left, right) => right.day.localeCompare(left.day) || right.total - left.total);
}

/** Adds up the days of each model, most used first. */
export function groupByModel(rows: UsageRow[]): ModelTotal[] {
  const totals = new Map<string, number>();
  for (const { model, total } of rows) totals.set(model, (totals.get(model) ?? 0) + total);
  return [...totals]
    .map(([model, tokens]) => ({ model, tokens }))
    .filter(({ tokens }) => tokens > 0)
    .sort((left, right) => right.tokens - left.tokens);
}
