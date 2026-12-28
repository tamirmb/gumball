import type { GroupUsage } from "@tokencount/shared";
import { useState, type ReactNode } from "react";
import { Table } from "./components.js";
import { formatCount, formatTick, formatUsage, valueOf } from "./format.js";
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

export function TrendChart({ trend, metric, title }: { trend: Trend; metric: Metric; title: string }) {
  const [selected, setSelected] = useState<number>();
  const { points, unit } = trend;
  const highest = niceCeiling(Math.max(...points.map(({ usage }) => (usage ? valueOf(usage, metric) : 0))));
  const labelEvery = Math.ceil(points.length / 6);
  const point = selected === undefined ? undefined : points[selected];
  return (
    <figure className="space-y-3">
      <figcaption className="font-medium">{title}</figcaption>
      <div className="flex gap-3 text-xs text-neutral-600 dark:text-neutral-400">
        <div aria-hidden className="relative h-48 w-12 shrink-0 tabular-nums">
          {[1, 0.5, 0].map((share) => (
            <span key={share} className="absolute right-0 translate-y-1/2" style={{ bottom: `${share * 100}%` }}>
              {formatTick(highest * share, metric)}
            </span>
          ))}
        </div>
        <div className="min-w-0 flex-1">
          <div className="relative h-48" onPointerLeave={() => setSelected(undefined)}>
            {[1, 0.5, 0].map((share) => (
              <div
                key={share}
                className={`absolute inset-x-0 border-t ${share === 0 ? "border-neutral-400 dark:border-neutral-600" : "border-neutral-200 dark:border-neutral-800"}`}
                style={{ bottom: `${share * 100}%` }}
              />
            ))}
            <div className="absolute inset-0 flex">
              {points.map((entry, index) => {
                const height = entry.usage ? (valueOf(entry.usage, metric) / highest) * 100 : 0;
                return (
                  <button
                    key={entry.step}
                    type="button"
                    aria-label={`${formatStep(entry.step, unit, true)}: ${describePoint(entry, metric)}`}
                    className="flex h-full min-w-0 flex-1 cursor-default items-end justify-center px-px outline-none"
                    onPointerEnter={() => setSelected(index)}
                    onFocus={() => setSelected(index)}
                    onBlur={() => setSelected(undefined)}
                  >
                    <span
                      className={`w-full max-w-6 rounded-t bg-series ${selected === index ? "opacity-70" : ""}`}
                      style={{ height: `${height}%`, minHeight: height > 0 ? 2 : 0 }}
                    />
                  </button>
                );
              })}
            </div>
            {point && selected !== undefined && (
              <div
                className="pointer-events-none absolute top-0 z-10 rounded-md border border-neutral-300 bg-white px-3 py-2 whitespace-nowrap shadow-sm dark:border-neutral-700 dark:bg-neutral-900"
                style={
                  selected < points.length / 2
                    ? { left: `${((selected + 1) / points.length) * 100}%` }
                    : { right: `${(1 - selected / points.length) * 100}%` }
                }
              >
                <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">{describePoint(point, metric)}</p>
                <p>{formatStep(point.step, unit, true)}</p>
                <p>{point.activePeople} active</p>
              </div>
            )}
          </div>
          <div aria-hidden className="mt-2 flex">
            {points.map((entry, index) => (
              <span key={entry.step} className="flex min-w-0 flex-1 justify-center overflow-visible whitespace-nowrap">
                {index % labelEvery === 0 && formatStep(entry.step, unit)}
              </span>
            ))}
          </div>
        </div>
      </div>
      <details className="text-sm">
        <summary className="cursor-pointer">Show as table</summary>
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

/** A thin bar whose length compares a value with the largest one next to it. */
export function Bar({ share }: { share: number }) {
  return (
    <span aria-hidden className="block h-2 w-full min-w-24">
      <span className="block h-full rounded-r bg-series" style={{ width: `${share * 100}%`, minWidth: share > 0 ? 2 : 0 }} />
    </span>
  );
}

/** Every value is printed next to its bar, so this needs no separate table. */
export function BarList({ title, items }: { title: string; items: { name: string; value: number; label: ReactNode }[] }) {
  const highest = Math.max(...items.map(({ value }) => value), 0);
  return (
    <figure className="space-y-3">
      <figcaption className="font-medium">{title}</figcaption>
      <ul className="space-y-3 text-sm">
        {items.map((item) => (
          <li key={item.name} className="space-y-1">
            <div className="flex justify-between gap-3">
              <span className="min-w-0 truncate">{item.name}</span>
              <span className="tabular-nums">{item.label}</span>
            </div>
            <Bar share={highest > 0 ? item.value / highest : 0} />
          </li>
        ))}
      </ul>
    </figure>
  );
}
