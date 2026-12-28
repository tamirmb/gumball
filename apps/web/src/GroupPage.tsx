import type { GroupSummary, OrgDetails, Period } from "@tokencount/shared";
import { Link, useNavigate, useParams, useSearch } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { Button, ErrorMessage, Select, TextInput } from "./components.js";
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

function GroupLink({ orgId, group, view, className, children }: {
  orgId: string;
  group: GroupSummary;
  view: GroupView;
  className: string;
  children: ReactNode;
}) {
  return group.parentId === null ? (
    <Link to="/groups/$orgId" params={{ orgId }} search={view} className={className}>{children}</Link>
  ) : (
    <Link to="/groups/$orgId/$groupId" params={{ orgId, groupId: group.id }} search={view} className={className}>{children}</Link>
  );
}

function Choice<Value extends string>({ label, value, options, onChange }: {
  label: string;
  value: Value;
  options: Record<Value, string>;
  onChange: (value: Value) => void;
}) {
  return (
    <Select aria-label={label} value={value} onChange={(event) => onChange(event.target.value as Value)}>
      {(Object.entries(options) as [Value, string][]).map(([option, name]) => (
        <option key={option} value={option}>{name}</option>
      ))}
    </Select>
  );
}

const localDay = (daysAgo: number) =>
  // The sv-SE locale formats dates as YYYY-MM-DD.
  new Date(Date.now() - daysAgo * 86_400_000).toLocaleDateString("sv-SE");

function RangeForm({ from, to, onChange }: { from: string; to: string; onChange: (range: { from: string; to: string }) => void }) {
  return (
    <form
      className="flex flex-wrap items-center gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        const days = new FormData(event.currentTarget);
        const [first, last] = [String(days.get("from")), String(days.get("to"))].sort();
        onChange({ from: first!, to: last! });
      }}
    >
      <TextInput type="date" name="from" aria-label="From" required min="2025-01-01" max="2099-12-31" defaultValue={from} />
      <TextInput type="date" name="to" aria-label="To" required min="2025-01-01" max="2099-12-31" defaultValue={to} />
      <Button type="submit">Apply</Button>
    </form>
  );
}

/** Offers everything in the period, plus the active choice, so it can always be undone. */
function Filter({ label, everything, options, value, onChange }: {
  label: string;
  everything: string;
  options: string[];
  value: string | undefined;
  onChange: (value: string | undefined) => void;
}) {
  const names = value && !options.includes(value) ? [...options, value] : options;
  if (names.length < 2 && !value) return null;
  return (
    <Select aria-label={label} value={value ?? ""} onChange={(event) => onChange(event.target.value || undefined)}>
      <option value="">{everything}</option>
      {names.map((name) => <option key={name}>{name}</option>)}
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
  return (
    <section className="space-y-6">
      <div className="flex flex-wrap gap-3">
        <Choice<Period | "custom">
          label="Period"
          value={from ? "custom" : period}
          options={{ ...PERIOD_NAMES, custom: "Custom range" }}
          onChange={(value) =>
            onChange(value === "custom" ? { from: localDay(29), to: localDay(0) } : { period: value, from: undefined, to: undefined })
          }
        />
        {from && to && <RangeForm key={`${from} ${to}`} from={from} to={to} onChange={onChange} />}
        <Choice label="Metric" value={metric} options={{ cost: "Cost", tokens: "Tokens" }} onChange={(value) => onChange({ metric: value })} />
        {tab === "leaderboard" && hasSubgroups && (
          <Choice label="Rank" value={ranking} options={{ people: "People", subgroups: "Subgroups" }} onChange={(value) => onChange({ rank: value })} />
        )}
        <Filter label="Model" everything="All models" options={usage.data?.filters.models ?? []} value={view.model} onChange={(model) => onChange({ model })} />
        <Filter label="App" everything="All apps" options={usage.data?.filters.apps ?? []} value={view.app} onChange={(app) => onChange({ app })} />
      </div>
      {usage.isPending && <p className="text-sm">Loading usage…</p>}
      {usage.isError && <ErrorMessage>{describeError(usage.error)}</ErrorMessage>}
      {usage.data && (
        // While another period loads, the previous numbers stay visible but faded.
        <div className={`space-y-4 ${usage.isPlaceholderData ? "opacity-50" : ""}`}>
          {tab === "overview" ? (
            <Overview data={usage.data} metric={metric} />
          ) : (
            <Leaderboard orgId={orgId} usage={usage.data} metric={metric} ranking={ranking} view={view} />
          )}
          <p className="text-sm text-neutral-600 dark:text-neutral-400">
            {metric === "cost" && "Cost is what this usage would cost at Claude API prices, not what anyone was billed. "}
            Days follow {usage.data.timezone} time.
            {group.canManage && (
              <>
                {" "}
                <a className="underline" download href={`/api/v1/orgs/${orgId}/groups/${group.id}/usage.csv?${query}`}>
                  Download as CSV
                </a>
              </>
            )}
          </p>
          <UnusualHours hours={usage.data.unusualHours} timezone={usage.data.timezone} />
        </div>
      )}
    </section>
  );
}

const definedOnly = (view: GroupView) =>
  Object.fromEntries(Object.entries(view).filter(([, value]) => value !== undefined)) as GroupView;

function Settings({ org, group }: { org: OrgDetails; group: GroupSummary }) {
  const isTopLevel = group.parentId === null;
  return (
    <>
      {isTopLevel && <NicknameSettings org={org} />}
      {isTopLevel && org.role === "owner" && <TopLevelSettings org={org} />}
      {isTopLevel && org.role === "owner" && <DeleteTopLevelGroup org={org} />}
      {!isTopLevel && <SubgroupSettings org={org} group={group} />}
    </>
  );
}

/** One page for every group. Without a group ID it shows the top-level group. */
export function GroupPage() {
  const { orgId, groupId } = useParams({ strict: false }) as { orgId: string; groupId?: string };
  const view = readView(useSearch({ strict: false }));
  const navigate = useNavigate();
  const org = useOrg(orgId);
  const devices = useDevices();
  if (org.isPending) return <Layout>{null}</Layout>;
  if (org.isError) return <Layout><ErrorMessage>{describeError(org.error)}</ErrorMessage></Layout>;
  const { groups } = org.data;
  const group = groups.find(({ id, parentId }) => (groupId ? id === groupId : parentId === null));
  if (!group) return <Layout><ErrorMessage>This group does not exist.</ErrorMessage></Layout>;

  const isTopLevel = group.parentId === null;
  const children = groups.filter(({ parentId }) => parentId === group.id);
  const isSharing = devices.data?.some((device) => device.sharedWith.some((share) => share.orgId === orgId));
  const hasSettings = isTopLevel || group.canManage;
  const tabs = (Object.keys(TAB_NAMES) as Tab[]).filter((name) => name !== "settings" || hasSettings);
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
      <div className="space-y-4">
        {!isTopLevel && (
          <nav aria-label="Parent groups" className="flex flex-wrap gap-2 text-sm">
            {listAncestors(groups, group).map((ancestor, index) => (
              <span key={ancestor.id} className="flex gap-2">
                {index > 0 && "/"}
                <GroupLink orgId={orgId} group={ancestor} view={view} className="underline">{ancestor.name}</GroupLink>
              </span>
            ))}
          </nav>
        )}
        <h1 className="text-2xl font-semibold">{group.name}</h1>
        {children.length > 0 && (
          <nav aria-label="Subgroups" className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
            {children.map((child) => (
              <GroupLink key={child.id} orgId={orgId} group={child} view={view} className="underline">{child.name}</GroupLink>
            ))}
          </nav>
        )}
        {devices.isSuccess && !isSharing && (
          <p className="text-sm">
            You are not sharing any usage with {org.data.name} yet.{" "}
            <a className="underline" href="/#devices">
              Choose which devices to share
            </a>
          </p>
        )}
        <nav aria-label="Group pages" className="flex gap-6 border-b border-neutral-300 text-sm dark:border-neutral-700">
          {tabs.map((name) => (
            <GroupLink
              key={name}
              orgId={orgId}
              group={group}
              view={readView({ ...view, tab: name })}
              className={`-mb-px border-b-2 py-2 ${name === tab ? "border-current font-semibold" : "border-transparent hover:underline"}`}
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
