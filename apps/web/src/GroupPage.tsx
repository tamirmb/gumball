import type { GroupSummary, OrgDetails, Period } from "@tokencount/shared";
import { Link, Navigate, useNavigate, useParams, useSearch } from "@tanstack/react-router";
import { Fragment, type ReactNode } from "react";
import { Icon } from "./artwork.js";
import { Button, ErrorMessage, Loading, Note, Select, Switch, TextInput } from "./components.js";
import { formatApp, formatModel } from "./format.js";
import { DeleteTopLevelGroup, NicknameSettings, SubgroupSettings, TopLevelSettings } from "./GroupSettings.js";
import { DEFAULT_VIEW, PERIOD_NAMES, readView, usageQuery, type GroupView, type Tab } from "./groupView.js";
import { Invites } from "./Invites.js";
import { Layout } from "./Layout.js";
import { Leaderboard } from "./Leaderboard.js";
import { Overview } from "./Overview.js";
import { SubgroupPeople, TopLevelPeople } from "./People.js";
import { describeError, useDevices, useGroupUsage, useOrg } from "./queries.js";
import { Subgroups } from "./Subgroups.js";
import { UnusualHours } from "./UnusualHours.js";

const TAB_NAMES: Record<Tab, string> = {
  leaderboard: "Leaderboard", overview: "Overview", people: "People", settings: "Settings",
};

/** The groups above this one, starting at the top-level group. */
function listAncestors(groups: GroupSummary[], group: GroupSummary): GroupSummary[] {
  const parent = groups.find(({ id }) => id === group.parentId);
  return parent ? [...listAncestors(groups, parent), parent] : [];
}

function GroupLink({ orgId, group, view, className, isCurrent, children }: {
  orgId: string;
  group: GroupSummary;
  view: GroupView;
  className?: string;
  /** Marks the open tab, which the address alone cannot always tell. */
  isCurrent?: boolean;
  children: ReactNode;
}) {
  const shared = {
    search: view,
    className,
    activeOptions: { exact: true },
    "aria-current": isCurrent ? ("page" as const) : undefined,
  };
  return group.parentId === null ? (
    <Link to="/groups/$orgId" params={{ orgId }} {...shared}>{children}</Link>
  ) : (
    <Link to="/groups/$orgId/$groupId" params={{ orgId, groupId: group.id }} {...shared}>{children}</Link>
  );
}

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

function Usage({ orgId, group, hasSubgroups, view, onChange }: {
  orgId: string;
  group: GroupSummary;
  hasSubgroups: boolean;
  view: GroupView;
  onChange: (changes: GroupView) => void;
}) {
  const { tab, period, metric, rank } = { ...DEFAULT_VIEW, ...definedOnly(view) };
  const { from, to } = view;
  const query = usageQuery(view);
  const usage = useGroupUsage(orgId, group.id, query);
  const ranking = hasSubgroups ? rank : "people";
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
          {!isOverview && hasSubgroups && (
            <Switch label="Rank" value={ranking} options={{ people: "People", subgroups: "Subgroups" }} onChange={(value) => onChange({ rank: value })} />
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
              <Leaderboard
                orgId={orgId}
                groupId={group.parentId === null ? undefined : group.id}
                usage={usage.data}
                ranking={ranking}
                view={view}
              />
            )}
            <div className="row between" style={{ marginTop: 24 }}>
              <p className="small muted prose">
                {(!isOverview || metric === "cost") && "Cost is what this usage would cost at Claude API prices, not what anyone was billed. "}
                Days follow {usage.data.timezone} time.
              </p>
              {group.canManage && (
                <a className="btn sm" download href={`/api/v1/orgs/${orgId}/groups/${group.id}/usage.csv?${query}`}>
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

function Settings({ org, group }: { org: OrgDetails; group: GroupSummary }) {
  const isTopLevel = group.parentId === null;
  return (
    <>
      {isTopLevel && <NicknameSettings org={org} />}
      {/* Managers find subgroups under People, which members do not have. */}
      {isTopLevel && !group.canManage && <Subgroups orgId={org.id} groups={org.groups} parent={group} />}
      {isTopLevel && org.role === "owner" && <TopLevelSettings org={org} />}
      {isTopLevel && org.role === "owner" && <DeleteTopLevelGroup org={org} />}
      {!isTopLevel && <SubgroupSettings org={org} group={group} />}
    </>
  );
}

/** One page for every group. Without a group ID it shows the top-level group, found by its ID or custom address. */
export function GroupPage() {
  const { orgId, groupId } = useParams({ strict: false }) as { orgId: string; groupId?: string };
  const view = readView(useSearch({ strict: false }));
  const navigate = useNavigate();
  const org = useOrg(orgId);
  const devices = useDevices();
  if (org.isPending) return <Layout>{null}</Layout>;
  if (org.isError) return <Layout><ErrorMessage>{describeError(org.error)}</ErrorMessage></Layout>;
  const { address, groups } = org.data;
  // Links by ID keep working, and lead to the custom address if there is one.
  // While refreshing, the address may be an old one that no longer works.
  if (address && address !== orgId && !org.isFetching) {
    return (
      <Layout>
        {groupId
          ? <Navigate to="/groups/$orgId/$groupId" params={{ orgId: address, groupId }} search={view} replace />
          : <Navigate to="/groups/$orgId" params={{ orgId: address }} search={view} replace />}
      </Layout>
    );
  }
  const group = groups.find(({ id, parentId }) => (groupId ? id === groupId : parentId === null));
  if (!group) return <Layout><ErrorMessage>This group does not exist.</ErrorMessage></Layout>;

  const isTopLevel = group.parentId === null;
  const children = groups.filter(({ parentId }) => parentId === group.id);
  const isSharing = devices.data?.some((device) => device.sharedWith.some((share) => share.orgId === org.data.id));
  // Members get the leaderboard, and settings for themselves on the top-level group.
  const isAllowed: Record<Tab, boolean> = {
    leaderboard: true, overview: group.canManage, people: group.canManage, settings: isTopLevel || group.canManage,
  };
  const tabs = (Object.keys(TAB_NAMES) as Tab[]).filter((name) => isAllowed[name]);
  const tab = tabs.find((name) => name === view.tab) ?? DEFAULT_VIEW.tab;
  const change = (changes: GroupView) => {
    const search = readView({ ...view, ...changes });
    void (isTopLevel
      ? navigate({ to: "/groups/$orgId", params: { orgId }, search, replace: true })
      : navigate({ to: "/groups/$orgId/$groupId", params: { orgId, groupId: group.id }, search, replace: true }));
  };
  return (
    // Remounting per group keeps half-typed names and new invite links from carrying over.
    <Layout key={group.id}>
      <div className="stack-2">
        {!isTopLevel && (
          <nav aria-label="Parent groups" className="crumbs">
            {listAncestors(groups, group).map((ancestor, index) => (
              <Fragment key={ancestor.id}>
                {index > 0 && <span>/</span>}
                <GroupLink orgId={orgId} group={ancestor} view={view}>{ancestor.name}</GroupLink>
              </Fragment>
            ))}
          </nav>
        )}
        <h1>{group.name}</h1>
        {children.length > 0 && (
          <nav aria-label="Subgroups" className="row">
            {children.map((child) => (
              <GroupLink key={child.id} orgId={orgId} group={child} view={view} className="btn sm">{child.name}</GroupLink>
            ))}
          </nav>
        )}
        {devices.isSuccess && !isSharing && (
          <Note icon="hidden">
            You are not sharing any usage with {org.data.name} yet. <a href="/#devices">Choose which devices to share</a>
          </Note>
        )}
        <nav aria-label="Group pages" className="tabs">
          {tabs.map((name) => (
            <GroupLink
              key={name}
              orgId={orgId}
              group={group}
              view={readView({ ...view, tab: name })}
              isCurrent={name === tab}
            >
              {TAB_NAMES[name]}
            </GroupLink>
          ))}
        </nav>
      </div>
      {(tab === "leaderboard" || tab === "overview") && (
        <Usage orgId={orgId} group={group} hasSubgroups={children.length > 0} view={{ ...view, tab }} onChange={change} />
      )}
      {tab === "people" && (
        <>
          {isTopLevel ? <TopLevelPeople org={org.data} /> : <SubgroupPeople org={org.data} group={group} />}
          <Subgroups orgId={orgId} groups={groups} parent={group} />
          {group.canManage && <Invites orgId={orgId} groupId={group.id} />}
        </>
      )}
      {tab === "settings" && <Settings org={org.data} group={group} />}
    </Layout>
  );
}
