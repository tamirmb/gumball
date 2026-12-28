import type { GroupSummary, OrgDetails } from "@tokencount/shared";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { AddressInput, Button, Checkbox, DangerZone, ErrorMessage, NameForm, Section, Select, TypeToConfirm } from "./components.js";
import { useFeedback } from "./feedback.js";
import { describeError, useChange, useMe } from "./queries.js";
import { listBelow } from "./Subgroups.js";

export function NicknameSettings({ org }: { org: OrgDetails }) {
  const change = useChange();
  const save = (nickname: string | null) =>
    change.mutate({ method: "PUT", path: `/orgs/${org.id}/nickname`, body: { nickname }, message: "Saved" });
  return (
    <Section title="Your nickname">
      <p className="prose">
        Members see it on leaderboards instead of your name. People who manage the group still see your name too.
      </p>
      <NameForm
        key={org.myNickname}
        label="Nickname"
        action="Save"
        initialValue={org.myNickname ?? ""}
        disabled={change.isPending}
        onSubmit={save}
      />
      {org.myNickname && <Button isSmall disabled={change.isPending} onClick={() => save(null)}>Use my name</Button>}
      {change.isError && <ErrorMessage>{describeError(change.error)}</ErrorMessage>}
    </Section>
  );
}

function AddressSettings({ org }: { org: OrgDetails }) {
  const navigate = useNavigate();
  const [address, setAddress] = useState(org.address ?? "");
  // The page may be open under the old address, which stops working.
  const change = useChange(() =>
    navigate({ to: "/groups/$orgId", params: { orgId: address || org.id }, search: { tab: "settings" }, replace: true }),
  );
  return (
    <>
      <form
        className="stack-2"
        style={{ maxWidth: "28rem" }}
        onSubmit={(event) => {
          event.preventDefault();
          change.mutate({ method: "PATCH", path: `/orgs/${org.id}`, body: { address: address || null }, message: "Saved" });
        }}
      >
        <AddressInput value={address} onChange={setAddress} />
        {org.address && address !== org.address && <p className="small">Links with the old address will stop working.</p>}
        <div>
          <Button type="submit" disabled={change.isPending || address === (org.address ?? "")}>Save address</Button>
        </div>
      </form>
      {change.isError && <ErrorMessage>{describeError(change.error)}</ErrorMessage>}
    </>
  );
}

/** True when a group above this one already hides names, so this group's own setting does not matter. */
function isAnonymizedAbove(org: OrgDetails, group: GroupSummary): boolean {
  const parent = org.groups.find(({ id }) => id === group.parentId);
  return parent !== undefined && (parent.anonymizesPeople || isAnonymizedAbove(org, parent));
}

export function TopLevelSettings({ org }: { org: OrgDetails }) {
  const change = useChange();
  const me = useMe();
  const root = org.groups.find(({ parentId }) => parentId === null)!;
  const update = (body: unknown) => change.mutate({ method: "PATCH", path: `/orgs/${org.id}`, body, message: "Saved" });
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
      {me.data?.features.customAddress && <AddressSettings org={org} />}
      <div>
        <Checkbox
          checked={org.allowedDomain !== null}
          disabled={change.isPending}
          onChange={(event) => update({ allowDomainJoin: event.target.checked })}
        >
          {org.allowedDomain
            ? `Anyone with a ${org.allowedDomain} Google account can join without an invite`
            : "Let anyone in my Google Workspace domain join without an invite"}
        </Checkbox>
        <Checkbox
          checked={org.showsIndividuals}
          disabled={change.isPending}
          onChange={(event) => update({ showsIndividuals: event.target.checked })}
        >
          Members can see each person's usage
        </Checkbox>
        <Checkbox
          checked={root.anonymizesPeople}
          disabled={change.isPending}
          onChange={(event) => update({ anonymizesPeople: event.target.checked })}
        >
          Hide names on leaderboards from members, here and in every subgroup
        </Checkbox>
      </div>
      <label className="field" style={{ maxWidth: "28rem" }}>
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
  const change = useChange(() => navigate({ to: "/groups" }));
  return (
    <DangerZone title="Delete group">
      <p className="prose">
        This deletes {org.name} and all of its subgroups for everyone in it, and cannot be undone. People keep their
        accounts and their own usage.
      </p>
      <TypeToConfirm
        target={org.name}
        action={`Delete ${org.name}`}
        disabled={change.isPending}
        onConfirm={() => change.mutate({ method: "DELETE", path: `/orgs/${org.id}`, body: { name: org.name } })}
      />
      {change.isError && <ErrorMessage>{describeError(change.error)}</ErrorMessage>}
    </DangerZone>
  );
}

export function SubgroupSettings({ org, group }: { org: OrgDetails; group: GroupSummary }) {
  const path = `/orgs/${org.id}/groups/${group.id}`;
  const change = useChange();
  const { ask } = useFeedback();
  const navigate = useNavigate();
  const remove = useChange(() => navigate({ to: "/groups/$orgId", params: { orgId: org.id } }));
  const root = org.groups.find(({ parentId }) => parentId === null)!;
  const parent = org.groups.find(({ id }) => id === group.parentId)!;
  const below = new Set(listBelow(org.groups, group.id).map((entry) => entry.group.id));
  const update = (body: unknown) => change.mutate({ method: "PATCH", path, body, message: "Saved" });
  const removeGroup = async () => {
    const isConfirmed = await ask({
      title: `Delete ${group.name}?`,
      body: `People stay in ${org.name}.`,
      action: "Delete",
      isDanger: true,
    });
    if (isConfirmed) remove.mutate({ method: "DELETE", path });
  };
  return (
    <>
      <Section title="Settings">
        <NameForm
          key={group.name}
          label="Group name"
          action="Rename"
          initialValue={group.name}
          disabled={change.isPending}
          onSubmit={(name) => update({ name })}
        />
        <Checkbox
          checked={group.allowSelfJoin}
          disabled={change.isPending}
          onChange={(event) => update({ allowSelfJoin: event.target.checked })}
        >
          Anyone in {org.name} can join this subgroup
        </Checkbox>
        <Checkbox
          checked={group.anonymizesPeople || isAnonymizedAbove(org, group)}
          disabled={change.isPending || isAnonymizedAbove(org, group)}
          onChange={(event) => update({ anonymizesPeople: event.target.checked })}
        >
          {isAnonymizedAbove(org, group)
            ? "Names are hidden from members, because a group above this one hides them"
            : "Hide names on the leaderboard from members, here and in every subgroup"}
        </Checkbox>
        {root.canManage && (
          <label className="field" style={{ maxWidth: "28rem" }}>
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
        {change.isError && <ErrorMessage>{describeError(change.error)}</ErrorMessage>}
      </Section>
      {parent.canManage && (
        <DangerZone title="Delete subgroup">
          <p>People stay in {org.name}.</p>
          <Button variant="danger" disabled={remove.isPending} onClick={removeGroup}>Delete {group.name}</Button>
          {remove.isError && <ErrorMessage>{describeError(remove.error)}</ErrorMessage>}
        </DangerZone>
      )}
    </>
  );
}
