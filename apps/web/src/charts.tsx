// Charts made of counted dots. The value is always printed too, so no chart relies on its shape alone.
import type { GroupUsage, UsageTotals } from "@tokencount/shared";
import { useState, type ReactNode } from "react";
import { Table } from "./components.js";
import { formatCount, formatTick, formatTokens, formatUsage, valueOf } from "./format.js";
import type { Metric } from "./groupView.js";

type Trend = GroupUsage["trend"];
type TrendPoint = Trend["points"][number];

/** Rounds up to 1, 2, 2.5 or 5 times a power of ten, so the axis has clean numbers. */
function niceCeiling(value: number): number {
  if (value <= 0) return 1;
  const power = 10 ** Math.floor(Math.log10(value));
  return [1, 2, 2.5, 5, 10].find((step) => step * power >= value * 0.999)! * power;
}

function formatStep(step: string, unit: Trend["unit"], isLong = false): string {
  const [day, hour] = step.split(" ");
  if (unit === "hour") return `${hour}:00`;
  const options: Intl.DateTimeFormatOptions =
    unit === "month"
      ? { month: "short", year: "numeric" }
      : { month: "short", day: "numeric", ...(isLong && { weekday: "short", year: "numeric" }) };
  return new Date(day!).toLocaleDateString("en-US", { ...options, timeZone: "UTC" });
}

const describePoint = (point: TrendPoint, metric: Metric) =>
  point.usage ? formatUsage(point.usage, metric) : "Hidden: fewer than 3 people active";

/** Next to the chosen column, on the side with more room. */
function placeTip(index: number, count: number) {
  const middle = ((index + 0.5) / count) * 100;
  return middle < 50 ? { left: `calc(${middle}% + 14px)` } : { right: `calc(${100 - middle}% + 14px)` };
}

export function TrendChart({ trend, metric, title }: { trend: Trend; metric: Metric; title: string }) {
  const [selected, setSelected] = useState<number>();
  const { points, unit } = trend;
  const valueAt = (point: TrendPoint) => (point.usage ? valueOf(point.usage, metric) : 0);
  const peak = points.reduce((best, point) => (valueAt(point) > valueAt(best) ? point : best));
  const ceiling = niceCeiling(valueAt(peak));
  const labelEvery = Math.ceil(points.length / 6);
  const point = selected === undefined ? undefined : points[selected];
  return (
    <figure className="stack-2">
      <figcaption className="row between">
        <h3>{title}</h3>
        {valueAt(peak) > 0 && (
          <span className="small muted">Highest: {formatStep(peak.step, unit, true)}, {describePoint(peak, metric)}</span>
        )}
      </figcaption>
      <div className="chart">
        <div className="y" aria-hidden>
          {[1, 0.5, 0].map((share) => <span key={share}>{formatTick(ceiling * share, metric)}</span>)}
        </div>
        <div className="plot" onPointerLeave={() => setSelected(undefined)}>
          <div className="cols">
            {points.map((entry, index) => (
              <button
                key={entry.step}
                type="button"
                aria-label={`${formatStep(entry.step, unit, true)}: ${describePoint(entry, metric)}`}
                onPointerEnter={() => setSelected(index)}
                onFocus={() => setSelected(index)}
                onBlur={() => setSelected(undefined)}
              >
                {entry.usage ? (
                  <span style={{ height: `${(valueAt(entry) / ceiling) * 100}%`, minHeight: valueAt(entry) > 0 ? 2 : 0 }} />
                ) : (
                  <span className="hidden" />
                )}
              </button>
            ))}
          </div>
          {point && selected !== undefined && (
            <div className="tip" style={placeTip(selected, points.length)}>
              <b>{describePoint(point, metric)}</b>
              {formatStep(point.step, unit, true)}
              <br />
              {point.activePeople} active
            </div>
          )}
        </div>
        <div className="x" aria-hidden>
          {points.map((entry, index) => (
            <span key={entry.step} className={(index / labelEvery) % 2 === 1 ? "alt" : undefined}>
              {index % labelEvery === 0 && formatStep(entry.step, unit)}
            </span>
          ))}
        </div>
      </div>
      <details>
        <summary>Show as table</summary>
        <Table
          headers={["When", metric === "cost" ? "Cost" : "Tokens", "Active people"]}
          textColumns={1}
          rows={points.map((entry) => ({
            key: entry.step,
            cells: [formatStep(entry.step, unit, true), describePoint(entry, metric), formatCount(entry.activePeople)],
          }))}
        />
      </details>
    </figure>
  );
}

/** A row of dots whose length compares a value with the largest one next to it. */
export function Bar({ share, isHidden = false }: { share: number; isHidden?: boolean }) {
  return (
    <span aria-hidden className={isHidden ? "bar hidden" : "bar"}>
      <span style={{ width: `${share * 100}%` }} />
    </span>
  );
}

export function BarList({ title, items }: { title: string; items: { name: string; value: number; label: ReactNode }[] }) {
  const highest = Math.max(...items.map(({ value }) => value), 0);
  return (
    <figure className="stack-2">
      <figcaption><h3>{title}</h3></figcaption>
      <ul className="bars">
        {items.map((item) => (
          <li key={item.name}>
            <div><span>{item.name}</span><span className="num">{item.label}</span></div>
            <Bar share={highest > 0 ? item.value / highest : 0} />
          </li>
        ))}
      </ul>
    </figure>
  );
}

/** One split bar for the kinds of token, which always keep the same order and shades. */
export function KindStrip({ usage }: { usage: UsageTotals }) {
  const kinds = [
    { name: "Cache read", value: usage.cacheReadTokens },
    { name: "Cache write", value: usage.cacheWriteTokens },
    { name: "Output", value: usage.outputTokens },
    { name: "Input", value: usage.inputTokens },
  ].map((kind, index) => ({ ...kind, color: `var(--kind-${index + 1})` }));
  const total = kinds.reduce((sum, { value }) => sum + value, 0) || 1;
  const formatShare = (value: number) => `${((value / total) * 100).toFixed(1)}%`;
  return (
    <figure className="stack-2">
      <figcaption><h3>Kinds of token</h3></figcaption>
      <div className="strip" role="img" aria-label={kinds.map(({ name, value }) => `${name} ${formatShare(value)}`).join(", ")}>
        {kinds.filter(({ value }) => value > 0).map(({ name, value, color }) => (
          <span key={name} style={{ flex: `${value / total} 1 0`, background: color }} />
        ))}
      </div>
      <ul className="bars">
        {kinds.map(({ name, value, color }) => (
          <li key={name}>
            <div>
              <span><i className="swatch" style={{ background: color }} />{name}</span>
              <span className="num">{formatTokens(value)} <span className="muted">{formatShare(value)}</span></span>
            </div>
          </li>
        ))}
      </ul>
    </figure>
  );
}
