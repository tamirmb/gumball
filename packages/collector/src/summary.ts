import { totalTokens, type UsageBucket } from "@tokencount/shared";

export type Period = "day" | "hour";

const HEADERS = ["Model", "Responses", "Input", "Output", "Cache read", "Cache write", "Total"];

/** Formats in the machine's timezone, for example "2026-12-28" or "2026-12-28 15:00". */
function localPeriod(hour: string, period: Period): string {
  const date = new Date(hour);
  const pad = (value: number) => String(value).padStart(2, "0");
  const day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  return period === "day" ? day : `${day} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function sumBuckets(buckets: UsageBucket[]): number[] {
  const sum = (pick: (bucket: UsageBucket) => number) =>
    buckets.reduce((total, bucket) => total + pick(bucket), 0);
  return [
    sum((bucket) => bucket.responseCount),
    sum((bucket) => bucket.inputTokens),
    sum((bucket) => bucket.outputTokens),
    sum((bucket) => bucket.cacheReadTokens),
    sum((bucket) => bucket.cacheWrite5mTokens + bucket.cacheWrite1hTokens),
    sum(totalTokens),
  ];
}

export function formatSummary(buckets: UsageBucket[], period: Period): string {
  const groups = new Map<string, { labels: string[]; buckets: UsageBucket[] }>();
  for (const bucket of buckets) {
    const model = bucket.speed === "standard" ? bucket.model : `${bucket.model} (${bucket.speed})`;
    const labels = [localPeriod(bucket.hour, period), model];
    const key = labels.join("\n");
    const group = groups.get(key) ?? { labels, buckets: [] };
    group.buckets.push(bucket);
    groups.set(key, group);
  }
  const toRow = (labels: string[], members: UsageBucket[]) => [
    ...labels,
    ...sumBuckets(members).map((value) => value.toLocaleString("en-US")),
  ];
  const rows = [...groups.entries()]
    .sort(([left], [right]) => (left < right ? -1 : 1))
    .map(([, group]) => toRow(group.labels, group.buckets));
  const table = [[period === "day" ? "Day" : "Hour", ...HEADERS], ...rows, toRow(["Total", ""], buckets)];
  const widths = table[0]!.map((_, column) => Math.max(...table.map((row) => row[column]!.length)));
  const lines = table.map((row) =>
    row
      .map((cell, column) => (column < 2 ? cell.padEnd(widths[column]!) : cell.padStart(widths[column]!)))
      .join("  "),
  );
  const rule = "-".repeat(lines[0]!.length);
  return [lines[0], rule, ...lines.slice(1, -1), rule, lines.at(-1)].join("\n");
}
