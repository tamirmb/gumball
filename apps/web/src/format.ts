import type { UsageTotals } from "@gumball/shared";
import type { Metric } from "./groupView.js";

const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const compactDollars = new Intl.NumberFormat("en-US", {
  style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 1,
});
const compactNumber = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });

export const formatCount = (value: number) => value.toLocaleString("en-US");
export const formatTokens = (value: number) => compactNumber.format(value);
export const formatShare = (value: number, total: number) => `${((value / total) * 100).toFixed(1)}%`;
export const valueOf = (usage: UsageTotals, metric: Metric) => usage[metric];

/** Unknown prices are named, so that they never look like free usage. */
export function formatCost(usage: UsageTotals): string {
  const cost = formatKnownCost(usage);
  return usage.unpricedTokens > 0 && cost !== "Unpriced" ? `${cost} + unpriced` : cost;
}

/** Leaves out the "+ unpriced" part, for places that mention it separately. */
export function formatKnownCost(usage: UsageTotals): string {
  if (usage.tokens > 0 && usage.unpricedTokens === usage.tokens) return "Unpriced";
  return formatDollars(usage.cost);
}

export const formatDollars = (cost: number) => (cost > 0 && cost < 0.01 ? "<$0.01" : dollars.format(cost));

export const formatUsage = (usage: UsageTotals, metric: Metric) =>
  metric === "cost" ? formatCost(usage) : formatTokens(usage.tokens);

export const formatTick = (value: number, metric: Metric) =>
  metric === "tokens" ? formatTokens(value) : value >= 10_000 ? compactDollars.format(value) : dollars.format(value).replace(/\.00$/, "");

/** Turns "claude-opus-5-6" into "Opus 5.6". Anything unfamiliar, such as a gateway's own name, stays as it is. */
export function formatModel(model: string): string {
  const match = /^claude-([a-z]+)-(\d{1,2})(?:-(\d{1,2}))?(?:-\d{8})?( \(\w+\))?$/.exec(model);
  if (!match) return model;
  const [, family, major, minor, speed = ""] = match;
  return `${family![0]!.toUpperCase()}${family!.slice(1)} ${major}${minor ? `.${minor}` : ""}${speed}`;
}

const APP_NAMES: Record<string, string> = { cli: "Terminal", "claude-vscode": "VS Code", "claude-desktop": "Desktop app" };
export const formatApp = (app: string) => APP_NAMES[app] ?? app;
