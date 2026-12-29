import type { GroupUsage, PersonUsage } from "@gumball/shared";
import { Token } from "./artwork.js";
import { Bar } from "./charts.js";
import { Empty, Table, Tag } from "./components.js";
import { formatCost, formatCount, formatTokens } from "./format.js";

/** Ranks by cost. Tokens decide between equal costs, such as usage without a known price. */
function rankPeople(people: PersonUsage[]): (PersonUsage & { rank: number })[] {
  const compare = (left: PersonUsage, right: PersonUsage) =>
    right.usage.cost - left.usage.cost || right.usage.tokens - left.usage.tokens;
  const sorted = [...people].sort(compare);
  // People with the same cost and tokens share a rank.
  return sorted.map((person) => ({ ...person, rank: sorted.findIndex((other) => compare(other, person) === 0) + 1 }));
}

/** The first three places get a token. */
export function RankMark({ rank }: { rank: number }) {
  return rank === 1 || rank === 2 || rank === 3 ? <Token rank={rank} /> : <span className="num" style={{ paddingLeft: 7 }}>{rank}</span>;
}

export function Leaderboard({ usage }: { usage: GroupUsage }) {
  if (usage.areIndividualsHidden) {
    return (
      <Empty icon="hidden" title="Only managers can see each person's usage here">
        <p>The owner of this group has chosen not to show members each other's usage.</p>
      </Empty>
    );
  }
  if (usage.people.length === 0) {
    return <Empty title="No shared usage in this period"><p>Try a longer period, or clear the model and app filters.</p></Empty>;
  }
  const highest = Math.max(...usage.people.map((person) => person.usage.cost));
  // Without names, the column would only repeat "Anonymous". Your own row keeps its "You" tag.
  const isAnonymous = usage.arePeopleAnonymous;
  return (
    <>
      {isAnonymous && (
        <div className="row">
          <Tag kind="warn">Anonymous leaderboard</Tag>
          <span className="small muted">Names are hidden from members. Owners and admins still see them.</span>
        </div>
      )}
      <Table
        kind="board"
        headers={["Rank", ...(isAnonymous ? [] : ["Name"]), "Cost", "", "Tokens", "Active days", "Sessions"]}
        textColumns={isAnonymous ? 3 : 4}
        rows={rankPeople(usage.people).map((person, index) => ({
          key: String(index),
          isMe: person.isMe,
          cells: [
            isAnonymous ? (
              <span className="row">
                <RankMark rank={person.rank} />
                {person.isMe && <Tag kind="you">You</Tag>}
              </span>
            ) : (
              <RankMark rank={person.rank} />
            ),
            ...(isAnonymous
              ? []
              : [
                  // The nickname, which only managers and the person see, gets a line of its own.
                  <div>
                    <span className="row">
                      {person.name}
                      {person.isMe && <Tag kind="you">You</Tag>}
                    </span>
                    {person.nickname && <span className="small muted">{person.nickname}</span>}
                  </div>,
                ]),
            <b className="num">{formatCost(person.usage)}</b>,
            <Bar share={highest > 0 ? person.usage.cost / highest : 0} />,
            formatTokens(person.usage.tokens),
            ...[person.activeDays, person.sessions].map(formatCount),
          ],
        }))}
      />
    </>
  );
}
