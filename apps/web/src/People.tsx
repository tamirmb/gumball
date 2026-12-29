import type { OrgDetails, OrgMember, OrgRole } from "@gumball/shared";
import { Button, ErrorMessage, Section, Select, Table, Tag } from "./components.js";
import { useFeedback } from "./feedback.js";
import { describeError, useChange, useOrgMembers, useSession } from "./queries.js";

export const ROLE_NAMES: Record<OrgRole, string> = { owner: "Owner", admin: "Admin", member: "Member" };

/** A name, marked when it is the viewer's own. */
function PersonName({ name, isMe }: { name: string; isMe: boolean }) {
  return <span>{name}{isMe && <> <Tag kind="you">You</Tag></>}</span>;
}

/** Everyone in the group. Only its owners and admins see this. */
export function People({ org }: { org: OrgDetails }) {
  const members = useOrgMembers(org.id);
  const change = useChange();
  const { ask } = useFeedback();
  const myId = useSession().data?.user.id;
  const isOwner = org.role === "owner";
  if (members.isPending) return null;
  const error = change.error ?? members.error;
  const people = members.data ?? [];
  const remove = async (person: OrgMember) => {
    const isConfirmed = await ask({
      title: `Remove ${person.name}?`,
      body: `They lose access to ${org.name}, and its invite code is replaced so they cannot use it to come back.`,
      action: "Remove",
      isDanger: true,
    });
    if (isConfirmed) change.mutate({ method: "DELETE", path: `/orgs/${org.id}/members/${person.userId}` });
  };
  return (
    <Section title="People">
      <Table
        headers={["Name", "Email", "Sharing usage", "Role", ""]}
        textColumns={4}
        rows={people.map((person) => ({
          key: person.userId,
          isMe: person.userId === myId,
          cells: [
            <PersonName name={person.name} isMe={person.userId === myId} />,
            person.email,
            person.isSharing ? <Tag kind="ok">Sharing</Tag> : <Tag>Not yet</Tag>,
            isOwner ? (
              <Select
                aria-label={`Role of ${person.name}`}
                value={person.role}
                disabled={change.isPending}
                onChange={(event) =>
                  change.mutate({
                    method: "PATCH",
                    path: `/orgs/${org.id}/members/${person.userId}`,
                    body: { role: event.target.value },
                    message: "Saved",
                  })
                }
              >
                {Object.entries(ROLE_NAMES).map(([role, name]) => (
                  <option key={role} value={role}>
                    {name}
                  </option>
                ))}
              </Select>
            ) : (
              <Tag>{ROLE_NAMES[person.role]}</Tag>
            ),
            (isOwner || person.role === "member") && (
              <Button isSmall disabled={change.isPending} onClick={() => remove(person)}>Remove</Button>
            ),
          ],
        }))}
      />
      {error && <ErrorMessage>{describeError(error)}</ErrorMessage>}
    </Section>
  );
}
