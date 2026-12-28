import type { GroupUsage, UsageTotals } from "@tokencount/shared";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { Bar } from "./charts.js";
import { Table } from "./components.js";
import { formatCost, formatCount, formatTokens, formatUsage, valueOf } from "./format.js";
import type { GroupView, Metric, Ranking } from "./groupView.js";

interface Entry {
  key: string;
  /** People outside every subgroup are listed last, because they are not a group. */
  isUnranked?: boolean;
  name: ReactNode;
  usage: UsageTotals | null;
  details: ReactNode[];
}

function rankEntries(entries: Entry[], metric: Metric): (Entry & { rank: number | null })[] {
  const valueIn = ({ usage }: Entry) => (usage ? valueOf(usage, metric) : -1);
  const sorted = [...entries].sort(
    (left, right) =>
      Number(left.isUnranked ?? false) - Number(right.isUnranked ?? false) ||
      valueIn(right) - valueIn(left) || (right.usage?.tokens ?? 0) - (left.usage?.tokens ?? 0),
  );
  // Equal values share a rank.
  return sorted.map((entry) => ({
    ...entry,
    rank: entry.usage && !entry.isUnranked ? sorted.findIndex((other) => valueIn(other) === valueIn(entry)) + 1 : null,
  }));
}

export function Leaderboard({
  orgId,
  usage,
  metric,
  ranking,
  view,
}: {
  orgId: string;
  usage: GroupUsage;
  metric: Metric;
  ranking: Ranking;
  view: GroupView;
}) {
  const isByPeople = ranking === "people";
  if (isByPeople && usage.areIndividualsHidden) {
    return <p className="text-sm">Only managers can see each person's usage here. The overview shows the group as a whole.</p>;
  }
  const entries: Entry[] = isByPeople
    ? usage.people.map((person, index) => ({
        key: String(index),
        name: (
          <span className={person.isMe ? "font-semibold" : ""}>
            {person.name}
            {person.nickname && ` (${person.nickname})`}
            {person.isMe && " (you)"}
          </span>
        ),
        usage: person.usage,
        details: [person.activeDays, person.sessions, person.usage.responses].map(formatCount),
      }))
    : usage.subgroups.map((group) => ({
        key: group.id ?? "none",
        isUnranked: group.id === null,
        name: group.id ? (
          <Link className="underline" to="/groups/$orgId/$groupId" params={{ orgId, groupId: group.id }} search={view}>
            {group.name}
          </Link>
        ) : (
          "Not in a subgroup"
        ),
        usage: group.usage,
        details: [
          `${group.activePeople} of ${group.memberCount}`,
          group.sessions === null ? "Hidden" : formatCount(group.sessions),
          group.usage ? formatCount(group.usage.responses) : "Hidden",
        ],
      }));
  if (entries.length === 0) {
    return <p className="text-sm">{isByPeople ? "No shared usage in this period." : "This group has no subgroups."}</p>;
  }
  const highest = Math.max(...entries.map((entry) => (entry.usage ? valueOf(entry.usage, metric) : 0)));
  const other: Metric = metric === "cost" ? "tokens" : "cost";
  const titles = { cost: "Cost", tokens: "Tokens" };
  return (
    <>
      <Table
        headers={["Rank", "Name", titles[metric], "", titles[other], isByPeople ? "Active days" : "Active people", "Sessions", "Responses"]}
        textColumns={4}
        rows={rankEntries(entries, metric).map((entry) => ({
          key: entry.key,
          cells: [
            entry.rank ?? "",
            entry.name,
            <span className="font-semibold tabular-nums">{entry.usage ? formatUsage(entry.usage, metric) : "Hidden"}</span>,
            <Bar share={entry.usage && highest > 0 ? valueOf(entry.usage, metric) / highest : 0} />,
            entry.usage ? (other === "cost" ? formatCost(entry.usage) : formatTokens(entry.usage.tokens)) : "Hidden",
            ...entry.details,
          ],
        }))}
      />
      {!isByPeople && (
        <p className="text-sm">
          Someone in two subgroups counts toward both.
          {entries.some((entry) => !entry.usage) && " Totals are hidden where fewer than 3 people were active."}
        </p>
      )}
    </>
  );
}
