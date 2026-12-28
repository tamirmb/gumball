import type { OrgDetails, Period } from "@tokencount/shared";
import { Link, Navigate, useNavigate, useParams, useSearch } from "@tanstack/react-router";
import { Icon } from "./artwork.js";
import { Button, ErrorMessage, Loading, Note, Select, Switch, TextInput } from "./components.js";
import { formatApp, formatModel } from "./format.js";
import { DeleteGroup, GroupSettings, NicknameSettings } from "./GroupSettings.js";
import { DEFAULT_VIEW, PERIOD_NAMES, readView, usageQuery, type GroupView, type Tab } from "./groupView.js";
import { Invites } from "./Invites.js";
import { Layout } from "./Layout.js";
import { Leaderboard } from "./Leaderboard.js";
import { Overview } from "./Overview.js";
import { People } from "./People.js";
import { describeError, useDevices, useGroupUsage, useOrg } from "./queries.js";
import { UnusualHours } from "./UnusualHours.js";

const TAB_NAMES: Record<Tab, string> = {
  leaderboard: "Leaderboard", overview: "Overview", people: "People", settings: "Settings",
};

const localDay = (daysAgo: number) =>
  // The sv-SE locale formats dates as YYYY-MM-DD.
  new Date(Date.now() - daysAgo * 86_400_000).toLocaleDateString("sv-SE");

function RangeForm({ from, to, onChange }: { from: string; to: string; onChange: (range: { from: string; to: string }) => void }) {
  const limits = { required: true, min: "2025-01-01", max: "2099-12-31", style: { width: "auto" } };
  return (
    <form
      className="row"
      onSubmit={(event) => {
        event.preventDefault();
        const days = new FormData(event.currentTarget);
        const [first, last] = [String(days.get("from")), String(days.get("to"))].sort();
        onChange({ from: first!, to: last! });
      }}
    >
      <label className="row small">From <TextInput type="date" name="from" defaultValue={from} {...limits} /></label>
      <label className="row small">To <TextInput type="date" name="to" defaultValue={to} {...limits} /></label>
      <Button type="submit">Apply</Button>
    </form>
  );
}

/** Offers everything in the period, plus the active choice, so it can always be undone. */
function Filter({ label, everything, options, formatName, value, onChange }: {
  label: string;
  everything: string;
  options: string[];
  formatName: (name: string) => string;
  value: string | undefined;
  onChange: (value: string | undefined) => void;
}) {
  const names = value && !options.includes(value) ? [...options, value] : options;
  if (names.length < 2 && !value) return null;
  return (
    <Select aria-label={label} value={value ?? ""} onChange={(event) => onChange(event.target.value || undefined)}>
      <option value="">{everything}</option>
      {names.map((name) => <option key={name} value={name}>{formatName(name)}</option>)}
    </Select>
  );
}

function Usage({ orgId, canManage, view, onChange }: {
  orgId: string;
  canManage: boolean;
  view: GroupView;
  onChange: (changes: GroupView) => void;
}) {
  const { tab, period, metric } = { ...DEFAULT_VIEW, ...definedOnly(view) };
  const { from, to } = view;
  const query = usageQuery(view);
  const usage = useGroupUsage(orgId, query);
  const isOverview = tab === "overview";
  return (
    <>
      <section className="stack-2">
        <div className="row">
          <Select
            aria-label="Period"
            value={from ? "custom" : period}
            onChange={(event) => {
              const value = event.target.value as Period | "custom";
              onChange(value === "custom" ? { from: localDay(29), to: localDay(0) } : { period: value, from: undefined, to: undefined });
            }}
          >
            {Object.entries({ ...PERIOD_NAMES, custom: "Custom range" }).map(([value, name]) => (
              <option key={value} value={value}>{name}</option>
            ))}
          </Select>
          <Filter label="Model" everything="All models" options={usage.data?.filters.models ?? []} formatName={formatModel} value={view.model} onChange={(model) => onChange({ model })} />
          <Filter label="App" everything="All apps" options={usage.data?.filters.apps ?? []} formatName={formatApp} value={view.app} onChange={(app) => onChange({ app })} />
          {isOverview && (
            <Switch label="Metric" value={metric} options={{ cost: "Cost", tokens: "Tokens" }} onChange={(value) => onChange({ metric: value })} />
          )}
        </div>
        {from && to && <RangeForm key={`${from} ${to}`} from={from} to={to} onChange={onChange} />}
        {usage.isPending && <Loading label="Loading usage" />}
        {usage.isError && <ErrorMessage>{describeError(usage.error)}</ErrorMessage>}
        {usage.data && (
          // While another period loads, the previous numbers stay visible but faded.
          <div className={usage.isPlaceholderData ? "stack-2 stale" : "stack-2"} style={{ marginTop: 28 }}>
            {isOverview && usage.data.overview ? (
              <Overview data={usage.data.overview} metric={metric} />
            ) : (
              <Leaderboard usage={usage.data} />
            )}
            <div className="row between" style={{ marginTop: 24 }}>
              <p className="small muted prose">
                {(!isOverview || metric === "cost") && "Cost is what this usage would cost at Claude API prices, not what anyone was billed. "}
                Days follow {usage.data.timezone} time.
              </p>
              {canManage && (
                <a className="btn sm" download href={`/api/v1/orgs/${orgId}/usage.csv?${query}`}>
                  <Icon name="download" size={16} />
                  Download CSV
                </a>
              )}
            </div>
          </div>
        )}
      </section>
      {usage.data && <UnusualHours hours={usage.data.unusualHours} timezone={usage.data.timezone} />}
    </>
  );
}

const definedOnly = (view: GroupView) =>
  Object.fromEntries(Object.entries(view).filter(([, value]) => value !== undefined)) as GroupView;

function Settings({ org }: { org: OrgDetails }) {
  return (
    <>
      <NicknameSettings org={org} />
      {org.role === "owner" && <GroupSettings org={org} />}
      {org.role === "owner" && <DeleteGroup org={org} />}
    </>
  );
}

/** A group's page, found by its ID or custom address. */
export function GroupPage() {
  const { orgId } = useParams({ strict: false }) as { orgId: string };
  const view = readView(useSearch({ strict: false }));
  const navigate = useNavigate();
  const org = useOrg(orgId);
  const devices = useDevices();
  if (org.isPending) return <Layout>{null}</Layout>;
  if (org.isError) return <Layout><ErrorMessage>{describeError(org.error)}</ErrorMessage></Layout>;
  const { address, canManage } = org.data;
  // Links by ID keep working, and lead to the custom address if there is one.
  // While refreshing, the address may be an old one that no longer works.
  if (address && address !== orgId && !org.isFetching) {
    return <Layout><Navigate to="/groups/$orgId" params={{ orgId: address }} search={view} replace /></Layout>;
  }

  const isSharing = devices.data?.some((device) => device.sharedWith.some((share) => share.orgId === org.data.id));
  // Members get the leaderboard, and settings for themselves.
  const isAllowed: Record<Tab, boolean> = { leaderboard: true, overview: canManage, people: canManage, settings: true };
  const tabs = (Object.keys(TAB_NAMES) as Tab[]).filter((name) => isAllowed[name]);
  const tab = tabs.find((name) => name === view.tab) ?? DEFAULT_VIEW.tab;
  const change = (changes: GroupView) =>
    void navigate({ to: "/groups/$orgId", params: { orgId }, search: readView({ ...view, ...changes }), replace: true });
  return (
    // Remounting per group keeps half-typed names and new invite links from carrying over.
    <Layout key={org.data.id}>
      <div className="stack-2">
        <h1>{org.data.name}</h1>
        {devices.isSuccess && !isSharing && (
          <Note icon="hidden">
            You are not sharing any usage with {org.data.name} yet. <a href="/#devices">Choose which devices to share</a>
          </Note>
        )}
        <nav aria-label="Group pages" className="tabs">
          {tabs.map((name) => (
            <Link
              key={name}
              to="/groups/$orgId"
              params={{ orgId }}
              search={readView({ ...view, tab: name })}
              activeOptions={{ exact: true }}
              aria-current={name === tab ? "page" : undefined}
            >
              {TAB_NAMES[name]}
            </Link>
          ))}
        </nav>
      </div>
      {(tab === "leaderboard" || tab === "overview") && (
        <Usage orgId={orgId} canManage={canManage} view={{ ...view, tab }} onChange={change} />
      )}
      {tab === "people" && (
        <>
          <People org={org.data} />
          <Invites orgId={orgId} />
        </>
      )}
      {tab === "settings" && <Settings org={org.data} />}
    </Layout>
  );
}
