import type { GroupUsage } from "@tokencount/shared";
import { BarList, TrendChart } from "./charts.js";
import { formatCount, formatKnownCost, formatTokens, formatUsage, valueOf } from "./format.js";
import type { Metric } from "./groupView.js";

const TREND_TITLES = { hour: "per hour", day: "per day", month: "per month" };

function Tile({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="space-y-1">
      <dt className="text-sm text-neutral-600 dark:text-neutral-400">{label}</dt>
      <dd className="text-2xl font-semibold">{value}</dd>
      {note && <dd className="text-sm text-neutral-600 dark:text-neutral-400">{note}</dd>}
    </div>
  );
}

export function Overview({ data, metric }: { data: GroupUsage; metric: Metric }) {
  const { usage, trend } = data;
  const mix = (items: GroupUsage["models"]) =>
    [...items]
      .sort((left, right) => valueOf(right.usage, metric) - valueOf(left.usage, metric))
      .map((item) => ({ name: item.name, value: valueOf(item.usage, metric), label: formatUsage(item.usage, metric) }));
  return (
    <div className="space-y-10">
      <dl className="grid grid-cols-2 gap-6 sm:grid-cols-4">
        <Tile
          label="Cost"
          value={usage ? formatKnownCost(usage) : "Hidden"}
          note={usage && usage.unpricedTokens > 0 ? `${formatTokens(usage.unpricedTokens)} tokens have no known price` : undefined}
        />
        <Tile label="Tokens" value={usage ? formatTokens(usage.tokens) : "Hidden"} />
        <Tile
          label="Active people"
          value={`${data.activePeople} of ${data.memberCount}`}
          note={`${data.sharingPeople} sharing usage`}
        />
        <Tile
          label="Sessions"
          value={data.sessions === null ? "Hidden" : formatCount(data.sessions)}
          note={usage ? `${formatCount(usage.responses)} responses` : undefined}
        />
      </dl>
      {!usage && <p className="text-sm">Totals are hidden because fewer than 3 people were active in this period.</p>}
      {usage && usage.tokens === 0 && <p className="text-sm">No shared usage in this period.</p>}
      {usage && usage.tokens > 0 && (
        <>
          {/* A single column would only repeat the total above. */}
          {trend.points.length > 1 && (
            <TrendChart trend={trend} metric={metric} title={`${metric === "cost" ? "Cost" : "Tokens"} ${TREND_TITLES[trend.unit]}`} />
          )}
          <div className="grid gap-10 sm:grid-cols-3">
            <BarList title="Models" items={mix(data.models)} />
            <BarList title="Apps" items={mix(data.apps)} />
            <BarList
              title="Kinds of token"
              items={[
                { name: "Cache read", value: usage.cacheReadTokens },
                { name: "Cache write", value: usage.cacheWriteTokens },
                { name: "Output", value: usage.outputTokens },
                { name: "Input", value: usage.inputTokens },
              ].map((item) => ({ ...item, label: formatTokens(item.value) }))}
            />
          </div>
        </>
      )}
    </div>
  );
}
