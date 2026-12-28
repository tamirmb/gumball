import type { GroupMember, GroupSummary, OrgDetails, OrgRole } from "@tokencount/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { request } from "./api.js";
import { Button, ErrorMessage, Section, Select, Table } from "./components.js";
import { describeError, useChange, useOrgMembers, useSession } from "./queries.js";

const ROLE_NAMES: Record<OrgRole, string> = { owner: "Owner", admin: "Admin", member: "Member" };

/** Everyone in a top-level group, including people who are in no subgroup. */
export function TopLevelPeople({ org }: { org: OrgDetails }) {
  const members = useOrgMembers(org.id);
  const change = useChange();
  const isOwner = org.role === "owner";
  const isAdmin = isOwner || org.role === "admin";
  if (members.isPending) return null;
  const error = change.error ?? members.error;
  const people = members.data ?? [];
  const showsDetails = people.some((person) => person.email !== undefined);
  return (
    <Section title="People">
      <Table
        headers={["Name", ...(showsDetails ? ["Email", "Sharing usage"] : []), "Role", ...(isAdmin ? [""] : [])]}
        textColumns={showsDetails ? 4 : 2}
        rows={people.map((person) => ({
          key: person.userId,
          cells: [
            person.name,
            ...(showsDetails ? [person.email, person.isSharing ? "Yes" : "Not yet"] : []),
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
              ROLE_NAMES[person.role]
            ),
            ...(isAdmin
              ? [
                  (isOwner || person.role === "member") && (
                    <Button
                      disabled={change.isPending}
                      onClick={() => {
                        if (window.confirm(`Remove ${person.name} from ${org.name} and all of its subgroups?`)) {
                          change.mutate({ method: "DELETE", path: `/orgs/${org.id}/members/${person.userId}` });
                        }
                      }}
                    >
                      Remove
                    </Button>
                  ),
                ]
              : []),
          ],
        }))}
      />
      {error && <ErrorMessage>{describeError(error)}</ErrorMessage>}
    </Section>
  );
}

/** People placed directly in a subgroup. They are picked from the top-level group. */
export function SubgroupPeople({ org, group }: { org: OrgDetails; group: GroupSummary }) {
  const path = `/orgs/${org.id}/groups/${group.id}/members`;
  const [selected, setSelected] = useState("");
  const change = useChange();
  const session = useSession();
  const people = useOrgMembers(org.id);
  const members = useQuery({
    queryKey: ["org", org.id, "group", group.id, "members"],
    queryFn: () => request<GroupMember[]>("GET", `/api/v1${path}`),
  });
  if (members.isPending) return null;
  const error = change.error ?? members.error;
  const list = members.data ?? [];
  const candidates = (people.data ?? []).filter((person) => !list.some(({ userId }) => userId === person.userId));
  const setRole = (userId: string, role: string) =>
    change.mutate({ method: "PUT", path: `${path}/${userId}`, body: { role } });
  return (
    <Section title="People">
      {list.length === 0 ? (
        <p className="text-sm">Nobody is directly in this group yet.</p>
      ) : (
        <Table
          headers={["Name", "Role", ""]}
          textColumns={2}
          rows={list.map((member) => ({
            key: member.userId,
            cells: [
              member.name,
              group.canManage ? (
                <Select
                  aria-label={`Role of ${member.name}`}
                  value={member.role}
                  disabled={change.isPending}
                  onChange={(event) => setRole(member.userId, event.target.value)}
                >
                  <option value="member">Member</option>
                  <option value="admin">Admin</option>
                </Select>
              ) : member.role === "admin" ? (
                "Admin"
              ) : (
                "Member"
              ),
              (group.canManage || (group.allowSelfJoin && member.userId === session.data?.user.id)) && (
                <Button
                  disabled={change.isPending}
                  onClick={() => change.mutate({ method: "DELETE", path: `${path}/${member.userId}` })}
                >
                  {member.userId === session.data?.user.id ? "Leave" : "Remove"}
                </Button>
              ),
            ],
          }))}
        />
      )}
      {group.canManage && candidates.length > 0 && (
        <div className="flex flex-wrap gap-3">
          <Select aria-label="Person to add" value={selected} onChange={(event) => setSelected(event.target.value)}>
            <option value="">Choose someone</option>
            {candidates.map((person) => (
              <option key={person.userId} value={person.userId}>
                {person.email ? `${person.name} (${person.email})` : person.name}
              </option>
            ))}
          </Select>
          <Button
            disabled={!selected || change.isPending}
            onClick={() => {
              setRole(selected, "member");
              setSelected("");
            }}
          >
            Add to group
          </Button>
        </div>
      )}
      {error && <ErrorMessage>{describeError(error)}</ErrorMessage>}
    </Section>
  );
}
