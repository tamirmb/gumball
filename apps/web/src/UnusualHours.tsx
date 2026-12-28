import type { UnusualHour } from "@tokencount/shared";
import { Section, Table, Tag } from "./components.js";
import { formatCount, formatTokens } from "./format.js";

const REASONS: Record<UnusualHour["reason"], string> = {
  too_much_per_response: "More tokens than its responses could hold",
  too_much_per_hour: "More than one person can use in an hour",
};

export function UnusualHours({ hours, timezone }: { hours: UnusualHour[]; timezone: string }) {
  if (hours.length === 0) return null;
  const formatHour = (hour: string) =>
    new Date(hour).toLocaleString(undefined, { timeZone: timezone, dateStyle: "medium", timeStyle: "short" });
  return (
    <Section title={<>Unusual usage <Tag kind="warn">{hours.length}</Tag></>}>
      <p className="prose">
        These hours look too high to be right. They still count in the totals. Only managers see this list.
      </p>
      <Table
        headers={["Name", "Hour", "Why", "Tokens", "Responses"]}
        textColumns={3}
        rows={hours.map((hour) => ({
          key: `${hour.name} ${hour.hour}`,
          cells: [hour.name, formatHour(hour.hour), REASONS[hour.reason], formatTokens(hour.tokens), formatCount(hour.responses)],
        }))}
      />
    </Section>
  );
}
