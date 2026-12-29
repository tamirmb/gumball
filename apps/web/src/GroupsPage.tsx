import type { Me } from "@gumball/shared";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { Button, ErrorMessage, Loading, Section, Table, Tag } from "./components.js";
import { useFeedback } from "./feedback.js";
import { InviteCodeForm } from "./InvitePage.js";
import { Layout } from "./Layout.js";
import { ROLE_NAMES } from "./People.js";
import { describeError, useChange, useMe, useSession } from "./queries.js";

function MyGroups({ orgs }: { orgs: Me["orgs"] }) {
  const userId = useSession().data!.user.id;
  const change = useChange();
  const { ask } = useFeedback();
  const [leaving, setLeaving] = useState("");
  const leave = async ({ id, name }: Me["orgs"][number]) => {
    const isConfirmed = await ask({ title: `Leave ${name}?`, body: "It will no longer see any of your usage.", action: "Leave" });
    if (!isConfirmed) return;
    setLeaving(name);
    change.mutate({ method: "DELETE", path: `/orgs/${id}/members/${userId}` });
  };
  // The section for joining says so instead.
  if (orgs.length === 0) return null;
  return (
    <>
      <Table
        headers={["Name", "Your role", ""]}
        textColumns={2}
        rows={orgs.map((org) => ({
          key: org.id,
          cells: [
            <Link to="/groups/$orgId" params={{ orgId: org.id }}>{org.name}</Link>,
            <Tag>{ROLE_NAMES[org.role]}</Tag>,
            <Button isSmall disabled={change.isPending} onClick={() => leave(org)}>Leave {org.name}</Button>,
          ],
        }))}
      />
      {change.isError && <ErrorMessage>You are still in {leaving}. {describeError(change.error)}</ErrorMessage>}
    </>
  );
}

/** Groups that accept anyone with this person's Google Workspace domain. */
function JoinableGroups({ orgs }: { orgs: Me["joinableOrgs"] }) {
  const join = useChange();
  if (orgs.length === 0) return null;
  return (
    <Section title="Groups you can join">
      <Table
        headers={["Name", ""]}
        textColumns={1}
        rows={orgs.map((org) => ({
          key: org.id,
          cells: [
            org.name,
            <Button isSmall disabled={join.isPending} onClick={() => join.mutate({ method: "POST", path: `/orgs/${org.id}/join` })}>
              Join {org.name}
            </Button>,
          ],
        }))}
      />
      {join.isError && <ErrorMessage>{describeError(join.error)}</ErrorMessage>}
    </Section>
  );
}

export function GroupsPage() {
  const me = useMe();
  return (
    <Layout>
      <section className="stack-2">
        <div className="row between">
          <h1>My groups</h1>
          {me.data?.canCreateOrg && <Link className="btn primary" to="/new-group">New group</Link>}
        </div>
        {me.isPending && <Loading label="Loading groups" />}
        {me.isError && <ErrorMessage>Your groups could not be loaded. Reload to try again.</ErrorMessage>}
        {me.data && <MyGroups orgs={me.data.orgs} />}
      </section>
      <Section title="Join with a code">
        {me.data?.orgs.length === 0 && (
          <p className="prose">You are not in a group yet. Ask someone who manages one for its invite code or link.</p>
        )}
        <InviteCodeForm />
      </Section>
      {me.data && <JoinableGroups orgs={me.data.joinableOrgs} />}
    </Layout>
  );
}
