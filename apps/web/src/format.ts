import type { UsageTotals } from "@tokencount/shared";
import type { Metric } from "./groupView.js";

const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const compactDollars = new Intl.NumberFormat("en-US", {
  style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 1,
});
const compactNumber = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });

export const formatCount = (value: number) => value.toLocaleString("en-US");
export const formatTokens = (value: number) => compactNumber.format(value);
export const valueOf = (usage: UsageTotals, metric: Metric) => usage[metric];

/** Unknown prices are named, so that they never look like free usage. */
export function formatCost(usage: UsageTotals): string {
  const cost = formatKnownCost(usage);
  return usage.unpricedTokens > 0 && cost !== "Unpriced" ? `${cost} + unpriced` : cost;
}

/** Leaves out the "+ unpriced" part, for places that mention it separately. */
export function formatKnownCost(usage: UsageTotals): string {
  if (usage.tokens > 0 && usage.unpricedTokens === usage.tokens) return "Unpriced";
  return usage.cost > 0 && usage.cost < 0.01 ? "<$0.01" : dollars.format(usage.cost);
}

export const formatUsage = (usage: UsageTotals, metric: Metric) =>
  metric === "cost" ? formatCost(usage) : formatTokens(usage.tokens);

export const formatTick = (value: number, metric: Metric) =>
  metric === "tokens" ? formatTokens(value) : value >= 10_000 ? compactDollars.format(value) : dollars.format(value).replace(/\.00$/, "");
