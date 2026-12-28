import type { GroupSummary } from "@tokencount/shared";
import { Link } from "@tanstack/react-router";
import { Button, ErrorMessage, NameForm, Section, Table, Tag } from "./components.js";
import { describeError, useChange, useSession } from "./queries.js";

export interface TreeEntry {
  group: GroupSummary;
  depth: number;
}

/** Lists everything below a group, with each group directly after its parent. */
export function listBelow(groups: GroupSummary[], parentId: string, depth = 0): TreeEntry[] {
  return groups
    .filter((group) => group.parentId === parentId)
    .flatMap((group) => [{ group, depth }, ...listBelow(groups, group.id, depth + 1)]);
}

export function Subgroups({
  orgId,
  groups,
  parent,
}: {
  orgId: string;
  groups: GroupSummary[];
  parent: GroupSummary;
}) {
  const change = useChange();
  const myId = useSession().data?.user.id;
  const entries = listBelow(groups, parent.id);
  if (entries.length === 0 && !parent.canManage) return null;
  return (
    <Section title="Subgroups">
      {entries.length > 0 && (
        <Table
          headers={["Name", "Your role", "People", ""]}
          textColumns={2}
          rows={entries.map(({ group, depth }) => ({
            key: group.id,
            cells: [
              <Link
                to="/groups/$orgId/$groupId"
                params={{ orgId, groupId: group.id }}
                style={{ marginLeft: `${depth * 1.5}rem` }}
              >
                {group.name}
              </Link>,
              group.myRole && <Tag>{group.myRole === "admin" ? "Admin" : "Member"}</Tag>,
              group.memberCount,
              // Members also leave here, because only managers see a group's people.
              group.allowSelfJoin && !group.myRole ? (
                <Button
                  isSmall
                  disabled={change.isPending}
                  onClick={() => change.mutate({ method: "POST", path: `/orgs/${orgId}/groups/${group.id}/join` })}
                >
                  Join
                </Button>
              ) : group.allowSelfJoin && group.myRole === "member" && !group.canManage && myId ? (
                <Button
                  isSmall
                  disabled={change.isPending}
                  onClick={() => change.mutate({ method: "DELETE", path: `/orgs/${orgId}/groups/${group.id}/members/${myId}` })}
                >
                  Leave
                </Button>
              ) : null,
            ],
          }))}
        />
      )}
      {parent.canManage && (
        <NameForm
          label="New subgroup"
          action="Add"
          disabled={change.isPending}
          onSubmit={(name) =>
            change.mutate({ method: "POST", path: `/orgs/${orgId}/groups`, body: { name, parentId: parent.id } })
          }
        />
      )}
      {change.isError && <ErrorMessage>{describeError(change.error)}</ErrorMessage>}
    </Section>
  );
}
