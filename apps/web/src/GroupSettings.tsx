import type { GroupSummary, OrgDetails } from "@tokencount/shared";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { Button, ErrorMessage, NameForm, Section, Select, TextInput } from "./components.js";
import { describeError, useChange } from "./queries.js";
import { listBelow } from "./Subgroups.js";

export function NicknameSettings({ org }: { org: OrgDetails }) {
  const change = useChange();
  const save = (nickname: string | null) =>
    change.mutate({ method: "PUT", path: `/orgs/${org.id}/nickname`, body: { nickname } });
  return (
    <Section title="Your nickname">
      <p className="text-sm">
        Members see it on leaderboards instead of your name. People who manage the group still see your name too.
      </p>
      <div className="flex flex-wrap gap-3">
        <NameForm
          key={org.myNickname}
          label="Nickname"
          action="Save"
          initialValue={org.myNickname ?? ""}
          disabled={change.isPending}
          onSubmit={save}
        />
        {org.myNickname && (
          <Button disabled={change.isPending} onClick={() => save(null)}>
            Use my name
          </Button>
        )}
      </div>
      {change.isError && <ErrorMessage>{describeError(change.error)}</ErrorMessage>}
    </Section>
  );
}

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
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={org.showsIndividuals}
          disabled={change.isPending}
          onChange={(event) => update({ showsIndividuals: event.target.checked })}
        />
        Members can see each person's usage
      </label>
      <label className="flex flex-wrap items-center gap-2 text-sm">
        Timezone for days, weeks and months
        <Select value={org.timezone} disabled={change.isPending} onChange={(event) => update({ timezone: event.target.value })}>
          {[...new Set([org.timezone, "UTC", ...Intl.supportedValuesOf("timeZone")])].map((timezone) => (
            <option key={timezone}>{timezone}</option>
          ))}
        </Select>
      </label>
      {change.isError && <ErrorMessage>{describeError(change.error)}</ErrorMessage>}
    </Section>
  );
}

export function DeleteTopLevelGroup({ org }: { org: OrgDetails }) {
  const navigate = useNavigate();
  const change = useChange(() => navigate({ to: "/" }));
  const [typed, setTyped] = useState("");
  return (
    <Section title="Delete group">
      <p className="text-sm">
        This deletes {org.name} and all of its subgroups for everyone in it, and cannot be undone. People keep their
        accounts and their own usage.
      </p>
      <form
        className="flex flex-wrap gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          change.mutate({ method: "DELETE", path: `/orgs/${org.id}`, body: { name: typed } });
        }}
      >
        <TextInput
          aria-label="Name of the group to delete"
          placeholder={`Type ${org.name} to confirm`}
          size={36}
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
        />
        <Button type="submit" disabled={change.isPending || typed !== org.name}>
          Delete {org.name}
        </Button>
      </form>
      {change.isError && <ErrorMessage>{describeError(change.error)}</ErrorMessage>}
    </Section>
  );
}

export function SubgroupSettings({ org, group }: { org: OrgDetails; group: GroupSummary }) {
  const path = `/orgs/${org.id}/groups/${group.id}`;
  const change = useChange();
  const navigate = useNavigate();
  const remove = useChange(() => navigate({ to: "/groups/$orgId", params: { orgId: org.id } }));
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
          disabled={remove.isPending}
          onClick={() => {
            if (window.confirm(`Delete ${group.name}? People stay in ${org.name}.`)) remove.mutate({ method: "DELETE", path });
          }}
        >
          Delete subgroup
        </Button>
      )}
      {remove.isError && <ErrorMessage>{describeError(remove.error)}</ErrorMessage>}
      {change.isError && <ErrorMessage>{describeError(change.error)}</ErrorMessage>}
    </Section>
  );
}

export function LeaveGroup({ orgId, name, userId }: { orgId: string; name: string; userId: string }) {
  const navigate = useNavigate();
  const change = useChange(() => navigate({ to: "/" }));
  return (
    <>
      <Button
        disabled={change.isPending}
        onClick={() => {
          if (window.confirm(`Leave ${name}? It will no longer see any of your usage.`)) {
            change.mutate({ method: "DELETE", path: `/orgs/${orgId}/members/${userId}` });
          }
        }}
      >
        Leave {name}
      </Button>
      {change.isError && <ErrorMessage>{describeError(change.error)}</ErrorMessage>}
    </>
  );
}
