import type { GroupOverview } from "@tokencount/shared";
import { BarList, KindStrip, TrendChart } from "./charts.js";
import { Note, Tile } from "./components.js";
import { formatApp, formatCount, formatKnownCost, formatModel, formatTokens, formatUsage, valueOf } from "./format.js";
import type { Metric } from "./groupView.js";

const TREND_TITLES = { hour: "per hour", day: "per day", month: "per month" };

/** Only managers see it. Totals here are never hidden, because managers may see each person anyway. */
export function Overview({ data, metric }: { data: GroupOverview; metric: Metric }) {
  const { usage, trend } = data;
  const mix = (items: GroupOverview["models"], formatName: (name: string) => string) =>
    [...items]
      .sort((left, right) => valueOf(right.usage, metric) - valueOf(left.usage, metric))
      .map((item) => ({ name: formatName(item.name), value: valueOf(item.usage, metric), label: formatUsage(item.usage, metric) }));
  return (
    <div className="stack-3">
      <dl className="tiles">
        <Tile
          label="Cost"
          value={formatKnownCost(usage)}
          note={usage.unpricedTokens > 0 && `${formatTokens(usage.unpricedTokens)} tokens have no known price`}
        />
        <Tile label="Tokens" value={formatTokens(usage.tokens)} />
        <Tile
          label="Active people"
          value={`${data.activePeople} of ${data.memberCount}`}
          note={`${data.sharingPeople} sharing usage`}
        />
        <Tile
          label="Sessions"
          value={formatCount(data.sessions)}
          note={`${formatCount(usage.responses)} responses`}
        />
      </dl>
      {usage.tokens === 0 && <Note>No shared usage in this period.</Note>}
      {usage.tokens > 0 && (
        <>
          {/* A single column would only repeat the total above. */}
          {trend.points.length > 1 && (
            <TrendChart trend={trend} metric={metric} title={`${metric === "cost" ? "Cost" : "Tokens"} ${TREND_TITLES[trend.unit]}`} />
          )}
          <div className="two">
            <BarList title="Models" items={mix(data.models, formatModel)} />
            <BarList title="Apps" items={mix(data.apps, formatApp)} />
          </div>
          <KindStrip usage={usage} />
        </>
      )}
    </div>
  );
}
