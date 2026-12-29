import { PUBLIC_PERIODS, type PublicLeaderboard, type PublicPeriod, type PublicRank } from "@gumball/shared";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import { request } from "./api.js";
import { Bar } from "./charts.js";
import { Button, Empty, ErrorMessage, Loading, Note, Switch, Table, Tag } from "./components.js";
import { formatCount, formatDollars, formatTokens } from "./format.js";
import { Layout } from "./Layout.js";
import { RankMark } from "./Leaderboard.js";
import { describeError, usePublicProfile, useSession } from "./queries.js";

const PERIOD_NAMES: Record<PublicPeriod, string> = { today: "Today", week: "This week", month: "This month", all: "All time" };

export interface PublicView {
  period?: PublicPeriod;
  page?: number;
}

/** Anyone can type anything into the address, so whatever makes no sense is dropped. */
export function readPublicView(search: Record<string, unknown>): PublicView {
  const period = PUBLIC_PERIODS.find((name) => name === search.period);
  const page = Number(search.page);
  return { ...(period && { period }), ...(Number.isInteger(page) && page > 1 && page <= 100_000 && { page }) };
}

/** Worded as in groups, so that a cost that leaves something out always says so. */
function formatPublicCost({ cost, hasUnpricedUsage }: PublicRank): string {
  if (cost === null) return "Unpriced";
  return hasUnpricedUsage ? `${formatDollars(cost)} + unpriced` : formatDollars(cost);
}

/** Also shows the sample on the home page. */
export function Ranking({ rows }: { rows: PublicRank[] }) {
  const highest = Math.max(...rows.map(({ cost }) => cost ?? 0));
  return (
    <Table
      kind="board"
      headers={["Rank", "Handle", "Cost", "", "Tokens", "Active days"]}
      textColumns={4}
      rows={rows.map((person) => ({
        key: person.handle,
        isMe: person.isMe,
        cells: [
          <RankMark rank={person.rank} />,
          <span className="row">{person.handle}{person.isMe && <Tag kind="you">You</Tag>}</span>,
          <b className="num">{formatPublicCost(person)}</b>,
          <Bar share={highest > 0 ? (person.cost ?? 0) / highest : 0} />,
          formatTokens(person.tokens),
          formatCount(person.activeDays),
        ],
      }))}
    />
  );
}

/** Joining needs a sign-in, which the page behind the link takes care of. */
function JoinLink() {
  const isSignedIn = Boolean(useSession().data);
  const profile = usePublicProfile(isSignedIn);
  if (isSignedIn && !profile.isSuccess) return null;
  const isJoined = profile.data?.isJoined;
  return (
    <Link className={isJoined ? "btn" : "btn primary"} to="/leaderboard/me">
      {isJoined ? "Manage my entry" : isSignedIn ? "Join the leaderboard" : "Sign in to join"}
    </Link>
  );
}

export function PublicLeaderboardPage() {
  const { period = "month", page = 1 } = readPublicView(useSearch({ strict: false }));
  const navigate = useNavigate();
  const profile = usePublicProfile(Boolean(useSession().data));
  const board = useQuery({
    queryKey: ["public-leaderboard", period, page],
    queryFn: () => request<PublicLeaderboard>("GET", `/api/v1/public/leaderboard?period=${period}&page=${page}`),
    placeholderData: keepPreviousData,
  });
  const show = (view: PublicView) => void navigate({ to: "/leaderboard", search: readPublicView({ period, ...view }) });
  const { rows = [], me = null, pageCount = 1, page: shownPage = 1 } = board.data ?? {};
  return (
    <Layout>
      <section className="stack-2">
        <div className="row between">
          <h1>Public leaderboard</h1>
          <JoinLink />
        </div>
        <p className="prose">Who gets the most out of Claude Code. Anyone can join, and nobody is listed without asking to be.</p>
        {profile.data?.isHidden && profile.data.isJoined && (
          <Note kind="warn" icon="hidden">A moderator has hidden you from this leaderboard, so nobody can see your entry.</Note>
        )}
        <div className="row">
          <Switch label="Period" value={period} options={PERIOD_NAMES} onChange={(value) => show({ period: value })} />
        </div>
        {board.isPending && <Loading label="Loading leaderboard" />}
        {board.isError && <ErrorMessage>{describeError(board.error)}</ErrorMessage>}
        {board.data && (
          <div className={board.isPlaceholderData ? "stack-2 stale" : "stack-2"}>
            {me && !rows.some(({ isMe }) => isMe) && (
              <Note>You are number {formatCount(me.rank)}, with {formatPublicCost(me)} and {formatTokens(me.tokens)} tokens.</Note>
            )}
            {rows.length > 0 ? (
              <Ranking rows={rows} />
            ) : (
              <Empty title="Nobody is on the board yet">
                <p>{period === "all" ? "Join, and the first place is yours." : "Try a longer period, or join and take the first place."}</p>
              </Empty>
            )}
            {pageCount > 1 && (
              <nav aria-label="Pages" className="row">
                <Button isSmall disabled={shownPage <= 1} onClick={() => show({ page: shownPage - 1 })}>Previous</Button>
                <span className="small">Page {formatCount(shownPage)} of {formatCount(pageCount)}</span>
                <Button isSmall disabled={shownPage >= pageCount} onClick={() => show({ page: shownPage + 1 })}>Next</Button>
              </nav>
            )}
          </div>
        )}
        <p className="small muted prose" style={{ marginTop: 24 }}>
          Usage is self-reported: it comes from people's own computers and is not verified. Hours that cannot be right are
          left out. Cost is what the usage would cost at Claude API prices, not what anyone was billed. Days follow UTC.
        </p>
      </section>
    </Layout>
  );
}
