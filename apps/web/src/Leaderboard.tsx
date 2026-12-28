import type { GroupUsage, UsageTotals } from "@tokencount/shared";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { Token } from "./artwork.js";
import { Bar } from "./charts.js";
import { Empty, HiddenTag, Table, Tag } from "./components.js";
import { formatCost, formatCount, formatTokens } from "./format.js";
import type { GroupView, Ranking } from "./groupView.js";

interface Entry {
  key: string;
  /** People outside every subgroup are listed last, because they are not a group. */
  isUnranked?: boolean;
  isMe?: boolean;
  name: ReactNode;
  usage: UsageTotals | null;
  details: ReactNode[];
}

/** Ranks by cost. Tokens decide between equal costs, such as usage without a known price. */
function rankEntries(entries: Entry[]): (Entry & { rank: number | null })[] {
  const compare = (left: Entry, right: Entry) =>
    (right.usage?.cost ?? -1) - (left.usage?.cost ?? -1) || (right.usage?.tokens ?? 0) - (left.usage?.tokens ?? 0);
  const sorted = [...entries].sort(
    (left, right) => Number(left.isUnranked ?? false) - Number(right.isUnranked ?? false) || compare(left, right),
  );
  // People with the same cost and tokens share a rank.
  return sorted.map((entry) => ({
    ...entry,
    rank: entry.usage && !entry.isUnranked ? sorted.findIndex((other) => compare(other, entry) === 0) + 1 : null,
  }));
}

/** The first three places get a token. */
function RankMark({ rank }: { rank: number }) {
  return rank === 1 || rank === 2 || rank === 3 ? <Token rank={rank} /> : <span className="num" style={{ paddingLeft: 7 }}>{rank}</span>;
}

export function Leaderboard({
  orgId,
  groupId,
  usage,
  ranking,
  view,
}: {
  orgId: string;
  /** Left out for the top-level group. */
  groupId?: string;
  usage: GroupUsage;
  ranking: Ranking;
  view: GroupView;
}) {
  const isByPeople = ranking === "people";
  if (isByPeople && usage.areIndividualsHidden) {
    const bySubgroups = { ...view, rank: "subgroups" } as const;
    return (
      <Empty icon="hidden" title="Only managers can see each person's usage here">
        {usage.subgroups.length > 0 && (
          groupId ? (
            <Link className="btn" to="/groups/$orgId/$groupId" params={{ orgId, groupId }} search={bySubgroups}>Rank subgroups</Link>
          ) : (
            <Link className="btn" to="/groups/$orgId" params={{ orgId }} search={bySubgroups}>Rank subgroups</Link>
          )
        )}
      </Empty>
    );
  }
  const entries: Entry[] = isByPeople
    ? usage.people.map((person, index) => ({
        key: String(index),
        isMe: person.isMe,
        name: (
          <span>
            {person.name}
            {person.nickname && <span className="muted"> ({person.nickname})</span>}
            {person.isMe && <> <Tag kind="you">You</Tag></>}
          </span>
        ),
        usage: person.usage,
        details: [person.activeDays, person.sessions, person.usage.responses].map(formatCount),
      }))
    : usage.subgroups.map((group) => ({
        key: group.id ?? "none",
        isUnranked: group.id === null,
        name: group.id ? (
          <Link to="/groups/$orgId/$groupId" params={{ orgId, groupId: group.id }} search={view}>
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
    return isByPeople ? (
      <Empty title="No shared usage in this period"><p>Try a longer period, or clear the model and app filters.</p></Empty>
    ) : (
      <Empty title="This group has no subgroups"><p>Rank people instead.</p></Empty>
    );
  }
  const highest = Math.max(...entries.map((entry) => entry.usage?.cost ?? 0));
  return (
    <>
      <Table
        kind="board"
        headers={["Rank", "Name", "Cost", "", "Tokens", isByPeople ? "Active days" : "Active people", "Sessions", "Responses"]}
        textColumns={4}
        rows={rankEntries(entries).map((entry) => ({
          key: entry.key,
          isMe: entry.isMe,
          cells: [
            entry.rank && <RankMark rank={entry.rank} />,
            entry.name,
            entry.usage ? <b className="num">{formatCost(entry.usage)}</b> : <HiddenTag />,
            <Bar share={entry.usage && highest > 0 ? entry.usage.cost / highest : 0} isHidden={!entry.usage} />,
            entry.usage ? formatTokens(entry.usage.tokens) : "Hidden",
            ...entry.details,
          ],
        }))}
      />
      {isByPeople && usage.arePeopleAnonymous && (
        <p className="small muted">This group hides names from members. People who manage it still see them.</p>
      )}
      {!isByPeople && (
        <p className="small muted">
          Someone in two subgroups counts toward both.
          {entries.some((entry) => !entry.usage) && " Totals are hidden where fewer than 3 people were active."}
        </p>
      )}
    </>
  );
}
