import type { DeviceSummary, HourlyUsage } from "@tokencount/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { request, type BrowserSession } from "./api.js";
import { Button, ErrorMessage, Table } from "./components.js";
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
        No usage in this period. Link a device below, then run <code>tokencount sync</code>.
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

function Devices() {
  const queryClient = useQueryClient();
  const devices = useQuery({
    queryKey: ["devices"],
    queryFn: () => request<DeviceSummary[]>("GET", "/api/v1/me/devices"),
  });
  const unlink = useMutation({
    mutationFn: (id: string) => request("DELETE", `/api/v1/devices/${id}`),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["devices"] }),
  });
  if (devices.isPending) return <p className="text-sm">Loading devices…</p>;
  if (devices.isError) return <ErrorMessage>Your devices could not be loaded. Reload to try again.</ErrorMessage>;
  return (
    <>
      {devices.data.length === 0 ? (
        <p className="text-sm">
          No linked devices. On your computer, run <code>tokencount login --server {window.location.origin}</code>
        </p>
      ) : (
        <Table
          headers={["Name", "Linked", "Last sync", ""]}
          textColumns={3}
          rows={devices.data.map((device) => ({
            key: device.id,
            cells: [
              device.name,
              formatTime(device.createdAt),
              formatTime(device.lastSyncAt),
              <Button
                disabled={unlink.isPending}
                onClick={() => {
                  if (window.confirm(`Unlink ${device.name}? Usage it already uploaded is kept.`)) {
                    unlink.mutate(device.id);
                  }
                }}
              >
                Unlink
              </Button>,
            ],
          }))}
        />
      )}
      {unlink.isError && <ErrorMessage>The device could not be unlinked. Please try again.</ErrorMessage>}
    </>
  );
}

export function UsagePage({ session }: { session: BrowserSession }) {
  const [days, setDays] = useState(30);
  const signOut = useMutation({
    mutationFn: () => request("POST", "/api/auth/sign-out", {}),
    onSuccess: () => window.location.assign("/"),
  });
  return (
    <div className="mx-auto max-w-5xl space-y-10 px-6 py-8">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <span className="font-semibold">tokencount</span>
        <div className="flex items-center gap-4 text-sm">
          {session.user.email}
          <Button disabled={signOut.isPending} onClick={() => signOut.mutate()}>
            Sign out
          </Button>
        </div>
      </header>
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-semibold">My usage</h1>
          <select
            aria-label="Period"
            className="rounded-md border border-neutral-300 bg-transparent px-3 py-2 text-sm dark:border-neutral-700"
            value={days}
            onChange={(event) => setDays(Number(event.target.value))}
          >
            <option value={7}>Last 7 days</option>
            <option value={30}>Last 30 days</option>
            <option value={90}>Last 90 days</option>
          </select>
        </div>
        <UsageTable days={days} />
      </section>
      <section className="space-y-4">
        <h2 className="text-xl font-semibold">Linked devices</h2>
        <Devices />
      </section>
    </div>
  );
}
