import type { OrgDetails } from "@tokencount/shared";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { AddressInput, Button, Checkbox, DangerZone, ErrorMessage, NameForm, Section, Select, TypeToConfirm } from "./components.js";
import { describeError, useChange, useMe } from "./queries.js";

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

export function GroupSettings({ org }: { org: OrgDetails }) {
  const change = useChange();
  const me = useMe();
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
          checked={org.anonymizesPeople}
          disabled={change.isPending}
          onChange={(event) => update({ anonymizesPeople: event.target.checked })}
        >
          Hide names on the leaderboard from members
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

export function DeleteGroup({ org }: { org: OrgDetails }) {
  const navigate = useNavigate();
  const change = useChange(() => navigate({ to: "/groups" }));
  return (
    <DangerZone title="Delete group">
      <p className="prose">
        This deletes {org.name} for everyone in it, and cannot be undone. People keep their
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
