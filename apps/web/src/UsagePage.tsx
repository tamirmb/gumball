import type { DeviceSummary, HourlyUsage, Me } from "@tokencount/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { request } from "./api.js";
import { Icon } from "./artwork.js";
import { Button, Empty, ErrorMessage, Loading, Section, Select, Switch, Table, Tag, Tile } from "./components.js";
import { CopyButton, useFeedback } from "./feedback.js";
import { formatApp, formatCount, formatModel, formatTokens } from "./format.js";
import { Layout } from "./Layout.js";
import { ModelBreakdown } from "./ModelBreakdown.js";
import { describeError, useChange, useDevices, useMe } from "./queries.js";
import { groupByDay, groupByModel } from "./usage.js";

const PERIOD_NAMES = { "1": "1 day", "7": "7 days", "30": "30 days", "90": "90 days" };
const ROWS_AT_FIRST = 8;
const DAY = 86_400_000;

function Usage({ days, hasDevices }: { days: number; hasDevices: boolean }) {
  const [showsAll, setShowsAll] = useState(false);
  const usage = useQuery({
    queryKey: ["usage", days],
    queryFn: () => request<HourlyUsage[]>("GET", `/api/v1/me/usage?days=${days}`),
  });
  if (usage.isPending) return <Loading label="Loading usage" />;
  if (usage.isError) return <ErrorMessage>Your usage could not be loaded. Reload to try again.</ErrorMessage>;
  const rows = groupByDay(usage.data);
  if (rows.length === 0) {
    return hasDevices ? (
      <Empty title="No usage in this period">
        <p>Try a longer period, or run <code>tokencount status</code> on a computer you linked.</p>
      </Empty>
    ) : (
      <Empty title="No usage yet">
        <p>Link a computer to start counting. You need Node.js 22.13 or later.</p>
      </Empty>
    );
  }
  const tokens = rows.reduce((sum, row) => sum + row.total, 0);
  const highlights = [
    // The exact number is there to check a sync against.
    { label: "Tokens", value: formatTokens(tokens), note: tokens >= 1000 ? formatCount(tokens) : undefined },
    { label: "Responses", value: formatCount(rows.reduce((sum, row) => sum + row.responses, 0)) },
    { label: "Active days", value: formatCount(new Set(rows.map(({ day }) => day)).size) },
  ];
  return (
    <>
      <dl className="tiles three">
        {highlights.map((highlight) => <Tile key={highlight.label} {...highlight} />)}
      </dl>
      <ModelBreakdown models={groupByModel(rows)} days={days} highlights={highlights} />
      <details className="stack-2">
        <summary>Show by day</summary>
        <Table
          kind="sticky"
          headers={["Day", "Model", "App", "Responses", "Input", "Output", "Cache read", "Cache write", "Total"]}
          textColumns={3}
          rows={(showsAll ? rows : rows.slice(0, ROWS_AT_FIRST)).map((row) => ({
            key: row.key,
            cells: [
              row.day, formatModel(row.model), formatApp(row.entrypoint),
              ...[row.responses, row.input, row.output, row.cacheRead, row.cacheWrite, row.total].map(formatCount),
            ],
          }))}
        />
        {!showsAll && rows.length > ROWS_AT_FIRST && (
          <Button onClick={() => setShowsAll(true)}>Show all {rows.length} rows</Button>
        )}
      </details>
    </>
  );
}

function SharingSelect({ device, org }: { device: DeviceSummary; org: { id: string; name: string } }) {
  const change = useChange();
  const { ask } = useFeedback();
  const share = device.sharedWith.find(({ orgId }) => orgId === org.id);
  const path = `/devices/${device.id}/shares/${org.id}`;
  const update = async (choice: string) => {
    if (choice !== "private") {
      change.mutate({ method: "PUT", path, body: { includeHistory: choice === "history" }, message: `Now shared with ${org.name}` });
      return;
    }
    const isConfirmed = await ask({
      title: `Stop sharing ${device.name}?`,
      body: `${org.name} will no longer see any usage from it.`,
      action: "Stop sharing",
    });
    if (isConfirmed) change.mutate({ method: "DELETE", path, message: `No longer shared with ${org.name}` });
  };
  return (
    <>
      <label>
        {org.name}
        <Select
          value={share ? "shared" : "private"}
          disabled={change.isPending}
          onChange={(event) => update(event.target.value)}
        >
          <option value="private">Not shared</option>
          {share && <option value="shared">Shared since {new Date(share.sharedSince).toLocaleDateString()}</option>}
          {!share && device.isLinked && <option value="now">Share from now on</option>}
          {!share && device.isLinked && <option value="history">Share, including the last 30 days</option>}
        </Select>
      </label>
      {change.isError && <ErrorMessage>{describeError(change.error)}</ErrorMessage>}
    </>
  );
}

/** A device that went quiet may have stopped syncing, so it stands out. */
function DeviceStatus({ device }: { device: DeviceSummary }) {
  if (!device.isLinked) return <Tag>Unlinked</Tag>;
  if (!device.lastSyncAt) return null;
  const quietDays = Math.floor((Date.now() - Date.parse(device.lastSyncAt)) / DAY);
  if (quietDays < 1) return <Tag kind="ok">Up to date</Tag>;
  return quietDays >= 7 ? <Tag kind="warn">Quiet for {quietDays} days</Tag> : null;
}

function Device({ device, orgs }: { device: DeviceSummary; orgs: Me["orgs"] }) {
  const remove = useChange();
  const { ask } = useFeedback();
  const unlink = async () => {
    const isConfirmed = await ask({
      title: `Unlink ${device.name}?`,
      body: "Usage it already uploaded is kept, and stays shared.",
      action: "Unlink",
    });
    if (isConfirmed) remove.mutate({ method: "DELETE", path: `/devices/${device.id}` });
  };
  const deleteUsage = async () => {
    const isConfirmed = await ask({
      title: `Delete ${device.name}?`,
      body: "This also deletes all usage it uploaded. It cannot be undone.",
      action: "Delete",
      isDanger: true,
    });
    if (isConfirmed) remove.mutate({ method: "DELETE", path: `/devices/${device.id}/usage` });
  };
  return (
    <div className="device">
      <Icon name="device" size={36} />
      <div>
        <h3>{device.name} <DeviceStatus device={device} /></h3>
        <p className="small muted">
          Last sync: {device.lastSyncAt ? new Date(device.lastSyncAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "Never"}
        </p>
      </div>
      <div className="row">
        {device.isLinked && <Button isSmall disabled={remove.isPending} onClick={unlink}>Unlink</Button>}
        <Button isSmall variant="danger" disabled={remove.isPending} onClick={deleteUsage}>Delete</Button>
      </div>
      {(orgs.length > 0 || remove.isError) && (
        <div className="shares">
          {orgs.map((org) => <SharingSelect key={org.id} device={device} org={org} />)}
          {remove.isError && <ErrorMessage>{describeError(remove.error)}</ErrorMessage>}
        </div>
      )}
    </div>
  );
}

function Setup() {
  const commands = [
    `npm install -g ${window.location.origin}/collector.tgz`,
    `tokencount login --server ${window.location.origin}`,
    "tokencount sync",
    "tokencount install-hook",
  ];
  return (
    <Section title="Link this computer" id="devices">
      <div className="term">
        <pre>{commands.map((command) => <span key={command}><i>$ </i>{command}{"\n"}</span>)}</pre>
        <CopyButton isSmall text={commands.join("\n")} />
      </div>
      <p className="prose">
        The last command keeps your usage up to date while you use Claude Code. Only token counts are sent, never
        prompts, code or file names. To see exactly what would be sent, run{" "}
        <code>tokencount sync --dry-run --json</code>.
      </p>
    </Section>
  );
}

function Devices({ orgs }: { orgs: Me["orgs"] }) {
  const devices = useDevices();
  if (devices.data?.length === 0) return <Setup />;
  return (
    <Section title="Devices" id="devices">
      {devices.isPending && <p>Loading devices…</p>}
      {devices.isError && <ErrorMessage>Your devices could not be loaded. Reload to try again.</ErrorMessage>}
      {devices.data && <div>{devices.data.map((device) => <Device key={device.id} device={device} orgs={orgs} />)}</div>}
    </Section>
  );
}

export function UsagePage() {
  const [period, setPeriod] = useState<keyof typeof PERIOD_NAMES>("30");
  const me = useMe();
  const devices = useDevices();
  return (
    <Layout>
      <section className="stack-2">
        <div className="row between">
          <h1>My usage</h1>
          <Switch label="Period" value={period} options={PERIOD_NAMES} onChange={setPeriod} />
        </div>
        <Usage key={period} days={Number(period)} hasDevices={devices.data?.length !== 0} />
      </section>
      <Devices orgs={me.data?.orgs ?? []} />
    </Layout>
  );
}
