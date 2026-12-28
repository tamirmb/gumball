// The single place that decides who may do what inside an org.
import type { GroupRole, OrgRole } from "@tokencount/shared";
import { and, eq, or } from "drizzle-orm";
import type { AppDatabase } from "./db/database.js";
import { groupMembers, groups, orgMembers, orgs } from "./db/schema.js";
import { forbidden, notFound } from "./errors.js";

export type Group = typeof groups.$inferSelect;

/** Returns the given groups and everything below them. */
export function withDescendants(allGroups: Group[], startIds: Iterable<string>): Set<string> {
  const found = new Set(startIds);
  // A Set visits items added during iteration, so this walks the whole tree.
  for (const id of found) {
    for (const group of allGroups) if (group.parentId === id) found.add(group.id);
  }
  return found;
}

export class Access {
  private readonly managedGroupIds: Set<string>;

  constructor(
    readonly orgId: string,
    readonly userId: string,
    readonly role: OrgRole,
    readonly groups: Group[],
    readonly groupRoles: Map<string, GroupRole>,
  ) {
    const administered = [...groupRoles].filter(([, groupRole]) => groupRole === "admin");
    this.managedGroupIds = this.isOrgAdmin
      ? new Set(groups.map((group) => group.id))
      : withDescendants(groups, administered.map(([groupId]) => groupId));
  }

  get isOwner(): boolean {
    return this.role === "owner";
  }

  get isOrgAdmin(): boolean {
    return this.role === "owner" || this.role === "admin";
  }

  get managesAnyGroup(): boolean {
    return this.managedGroupIds.size > 0;
  }

  canManage(groupId: string): boolean {
    return this.managedGroupIds.has(groupId);
  }

  /** Finds a group in this org. A group from another org looks like it does not exist. */
  group(groupId: string): Group {
    const group = this.groups.find(({ id }) => id === groupId);
    if (!group) throw notFound();
    return group;
  }

  managedGroup(groupId: string): Group {
    const group = this.group(groupId);
    if (!this.canManage(groupId)) throw forbidden();
    return group;
  }

  requireOwner(): void {
    if (!this.isOwner) throw forbidden();
  }

  requireOrgAdmin(): void {
    if (!this.isOrgAdmin) throw forbidden();
  }
}

/** Returns a lookup for the people in a group, including its subgroups, each once. */
export function loadGroupPeople(database: AppDatabase, access: Access): (group: Group) => Set<string> {
  const everyone = database
    .select({ userId: orgMembers.userId })
    .from(orgMembers)
    .where(eq(orgMembers.orgId, access.orgId))
    .all();
  const memberships = database.select().from(groupMembers).where(eq(groupMembers.orgId, access.orgId)).all();
  return (group) => {
    if (group.parentId === null) return new Set(everyone.map(({ userId }) => userId));
    const included = withDescendants(access.groups, [group.id]);
    return new Set(memberships.filter(({ groupId }) => included.has(groupId)).map(({ userId }) => userId));
  };
}

/**
 * Accepts the org's ID or its custom address. Fails with "not found" for
 * non-members, so they cannot tell which orgs exist.
 */
export function loadAccess(database: AppDatabase, idOrAddress: string, userId: string): Access {
  const membership = database
    .select({ orgId: orgMembers.orgId, role: orgMembers.role })
    .from(orgMembers)
    .innerJoin(orgs, eq(orgs.id, orgMembers.orgId))
    .where(
      and(
        or(eq(orgs.id, idOrAddress), eq(orgs.address, idOrAddress.toLowerCase())),
        eq(orgMembers.userId, userId),
      ),
    )
    .get();
  if (!membership) throw notFound();
  const { orgId } = membership;
  const orgGroups = database.select().from(groups).where(eq(groups.orgId, orgId)).all();
  const memberships = database
    .select()
    .from(groupMembers)
    .where(and(eq(groupMembers.orgId, orgId), eq(groupMembers.userId, userId)))
    .all();
  const groupRoles = new Map(memberships.map(({ groupId, role }) => [groupId, role]));
  return new Access(orgId, userId, membership.role, orgGroups, groupRoles);
}
