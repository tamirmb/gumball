import type { GroupSummary, OrgDetails } from "@tokencount/shared";
import { useNavigate } from "@tanstack/react-router";
import { Button, ErrorMessage, NameForm, Section, Select } from "./components.js";
import { describeError, useChange } from "./queries.js";
import { listBelow } from "./Subgroups.js";

export function TopLevelSettings({ org }: { org: OrgDetails }) {
  const change = useChange();
  const update = (body: unknown) => change.mutate({ method: "PATCH", path: `/orgs/${org.id}`, body });
  return (
    <Section title="Settings">
      <NameForm
        key={org.name}
        label="Group name"
        action="Rename"
        initialValue={org.name}
        disabled={change.isPending}
        onSubmit={(name) => update({ name })}
      />
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={org.allowedDomain !== null}
          disabled={change.isPending}
          onChange={(event) => update({ allowDomainJoin: event.target.checked })}
        />
        {org.allowedDomain
          ? `Anyone with a ${org.allowedDomain} Google account can join without an invite`
          : "Let anyone in my Google Workspace domain join without an invite"}
      </label>
      {change.isError && <ErrorMessage>{describeError(change.error)}</ErrorMessage>}
    </Section>
  );
}

export function SubgroupSettings({ org, group }: { org: OrgDetails; group: GroupSummary }) {
  const path = `/orgs/${org.id}/groups/${group.id}`;
  const change = useChange();
  const navigate = useNavigate();
  const root = org.groups.find(({ parentId }) => parentId === null)!;
  const parent = org.groups.find(({ id }) => id === group.parentId)!;
  const below = new Set(listBelow(org.groups, group.id).map((entry) => entry.group.id));
  const update = (body: unknown) => change.mutate({ method: "PATCH", path, body });
  return (
    <Section title="Settings">
      <NameForm
        key={group.name}
        label="Group name"
        action="Rename"
        initialValue={group.name}
        disabled={change.isPending}
        onSubmit={(name) => update({ name })}
      />
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={group.allowSelfJoin}
          disabled={change.isPending}
          onChange={(event) => update({ allowSelfJoin: event.target.checked })}
        />
        Anyone in {org.name} can join this subgroup
      </label>
      {root.canManage && (
        <label className="flex flex-wrap items-center gap-2 text-sm">
          Inside
          <Select value={parent.id} disabled={change.isPending} onChange={(event) => update({ parentId: event.target.value })}>
            <option value={root.id}>{org.name}</option>
            {listBelow(org.groups, root.id)
              .filter((entry) => entry.group.id !== group.id && !below.has(entry.group.id))
              .map((entry) => (
                <option key={entry.group.id} value={entry.group.id}>
                  {"\u00a0\u00a0".repeat(entry.depth + 1) + entry.group.name}
                </option>
              ))}
          </Select>
        </label>
      )}
      {parent.canManage && (
        <Button
          disabled={change.isPending}
          onClick={() => {
            if (window.confirm(`Delete ${group.name}? People stay in ${org.name}.`)) {
              change.mutate(
                { method: "DELETE", path },
                { onSuccess: () => navigate({ to: "/groups/$orgId", params: { orgId: org.id } }) },
              );
            }
          }}
        >
          Delete subgroup
        </Button>
      )}
      {change.isError && <ErrorMessage>{describeError(change.error)}</ErrorMessage>}
    </Section>
  );
}

export function LeaveGroup({ orgId, name, userId }: { orgId: string; name: string; userId: string }) {
  const change = useChange();
  const navigate = useNavigate();
  return (
    <>
      <Button
        disabled={change.isPending}
        onClick={() => {
          if (window.confirm(`Leave ${name}? It will no longer see any of your usage.`)) {
            change.mutate(
              { method: "DELETE", path: `/orgs/${orgId}/members/${userId}` },
              { onSuccess: () => navigate({ to: "/" }) },
            );
          }
        }}
      >
        Leave {name}
      </Button>
      {change.isError && <ErrorMessage>{describeError(change.error)}</ErrorMessage>}
    </>
  );
}
