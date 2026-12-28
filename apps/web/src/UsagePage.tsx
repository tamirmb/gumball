import type { DeviceSummary, HourlyUsage, Me } from "@tokencount/shared";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { request } from "./api.js";
import { Button, ErrorMessage, Section, Select, Table } from "./components.js";
import { Layout } from "./Layout.js";
import { LeaveGroup } from "./GroupSettings.js";
import { describeError, useChange, useDevices, useMe, useSession } from "./queries.js";
import { groupByDay } from "./usage.js";

const formatNumber = (value: number) => value.toLocaleString();
const formatTime = (value: string | null) => (value ? new Date(value).toLocaleString() : "Never");

function UsageTable({ days }: { days: number }) {
  const usage = useQuery({
    queryKey: ["usage", days],
    queryFn: () => request<HourlyUsage[]>("GET", `/api/v1/me/usage?days=${days}`),
  });
  if (usage.isPending) return <p className="text-sm">Loading usage…</p>;
  if (usage.isError) return <ErrorMessage>Your usage could not be loaded. Reload to try again.</ErrorMessage>;
  const rows = groupByDay(usage.data);
  if (rows.length === 0) {
    return (
      <p className="text-sm">
        No usage in this period. Link a computer below, or run <code>tokencount status</code> on one you already linked.
      </p>
    );
  }
  return (
    <>
      <p className="text-lg font-semibold">
        {formatNumber(rows.reduce((sum, row) => sum + row.total, 0))} tokens in{" "}
        {formatNumber(rows.reduce((sum, row) => sum + row.responses, 0))} responses
      </p>
      <Table
        headers={["Day", "Model", "App", "Responses", "Input", "Output", "Cache read", "Cache write", "Total"]}
        textColumns={3}
        rows={rows.map((row) => ({
          key: row.key,
          cells: [
            row.day, row.model, row.entrypoint,
            ...[row.responses, row.input, row.output, row.cacheRead, row.cacheWrite, row.total].map(formatNumber),
          ],
        }))}
      />
    </>
  );
}

function SharingSelect({ device, org }: { device: DeviceSummary; org: { id: string; name: string } }) {
  const change = useChange();
  const share = device.sharedWith.find(({ orgId }) => orgId === org.id);
  const path = `/devices/${device.id}/shares/${org.id}`;
  const update = (choice: string) => {
    if (choice === "private") {
      if (window.confirm(`Stop sharing ${device.name}? ${org.name} will no longer see any usage from it.`)) {
        change.mutate({ method: "DELETE", path });
      }
      return;
    }
    change.mutate({ method: "PUT", path, body: { includeHistory: choice === "history" } });
  };
  return (
    <label className="flex items-center gap-2">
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
      {change.isError && <ErrorMessage>{describeError(change.error)}</ErrorMessage>}
    </label>
  );
}

function Devices({ orgs }: { orgs: Me["orgs"] }) {
  const devices = useDevices();
  const remove = useChange();
  if (devices.isPending) return <p className="text-sm">Loading devices…</p>;
  if (devices.isError) return <ErrorMessage>Your devices could not be loaded. Reload to try again.</ErrorMessage>;
  if (devices.data.length === 0) {
    return (
      <div className="space-y-3 text-sm">
        <p>No linked devices. With Node.js 22.13 or later on your computer, run:</p>
        <pre className="overflow-x-auto rounded-md border border-neutral-300 p-4 dark:border-neutral-700">
          {[
            `npm install -g ${window.location.origin}/collector.tgz`,
            `tokencount login --server ${window.location.origin}`,
            "tokencount sync",
            "tokencount install-hook",
          ].join("\n")}
        </pre>
        <p>
          The last command keeps your usage up to date while you use Claude Code. Only token counts are sent, never
          prompts, code or file names. To see exactly what would be sent, run{" "}
          <code>tokencount sync --dry-run --json</code>.
        </p>
      </div>
    );
  }
  return (
    <>
      <Table
        headers={["Name", "Last sync", ...(orgs.length > 0 ? ["Sharing"] : []), ""]}
        textColumns={orgs.length > 0 ? 3 : 2}
        rows={devices.data.map((device) => ({
          key: device.id,
          cells: [
            device.name,
            formatTime(device.lastSyncAt),
            ...(orgs.length > 0
              ? [
                  <div className="space-y-2">
                    {orgs.map((org) => (
                      <SharingSelect key={org.id} device={device} org={org} />
                    ))}
                  </div>,
                ]
              : []),
            <div className="flex items-center justify-end gap-3">
              {device.isLinked ? (
                <Button
                  disabled={remove.isPending}
                  onClick={() => {
                    if (window.confirm(`Unlink ${device.name}? Usage it already uploaded is kept, and stays shared.`)) {
                      remove.mutate({ method: "DELETE", path: `/devices/${device.id}` });
                    }
                  }}
                >
                  Unlink
                </Button>
              ) : (
                "Unlinked"
              )}
              <Button
                disabled={remove.isPending}
                onClick={() => {
                  if (window.confirm(`Delete ${device.name} and all usage it uploaded? This cannot be undone.`)) {
                    remove.mutate({ method: "DELETE", path: `/devices/${device.id}/usage` });
                  }
                }}
              >
                Delete
              </Button>
            </div>,
          ],
        }))}
      />
      {remove.isError && <ErrorMessage>{describeError(remove.error)}</ErrorMessage>}
    </>
  );
}

function Groups({ me, userId }: { me: Me; userId: string }) {
  const join = useChange();
  if (me.orgs.length === 0 && me.joinableOrgs.length === 0) return null;
  return (
    <Section title="Groups">
      <Table
        headers={["Name", ""]}
        textColumns={1}
        rows={[
          ...me.orgs.map((org) => ({
            key: org.id,
            cells: [
              <Link className="underline" to="/groups/$orgId" params={{ orgId: org.id }}>
                {org.name}
              </Link>,
              <LeaveGroup orgId={org.id} name={org.name} userId={userId} />,
            ],
          })),
          ...me.joinableOrgs.map((org) => ({
            key: org.id,
            cells: [
              org.name,
              <Button
                disabled={join.isPending}
                onClick={() => join.mutate({ method: "POST", path: `/orgs/${org.id}/join` })}
              >
                Join {org.name}
              </Button>,
            ],
          })),
        ]}
      />
      {join.isError && <ErrorMessage>{describeError(join.error)}</ErrorMessage>}
    </Section>
  );
}

export function UsagePage() {
  const [days, setDays] = useState(30);
  const me = useMe();
  const session = useSession();
  return (
    <Layout>
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-semibold">My usage</h1>
          <Select aria-label="Period" value={days} onChange={(event) => setDays(Number(event.target.value))}>
            <option value={7}>Last 7 days</option>
            <option value={30}>Last 30 days</option>
            <option value={90}>Last 90 days</option>
          </Select>
        </div>
        <UsageTable days={days} />
      </section>
      <div id="devices">
        <Section title="Devices">
          <Devices orgs={me.data?.orgs ?? []} />
        </Section>
      </div>
      {me.data && session.data && <Groups me={me.data} userId={session.data.user.id} />}
    </Layout>
  );
}
