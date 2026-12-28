// The single place that decides who may do what inside an org.
import type { OrgRole } from "@tokencount/shared";
import { and, eq, or } from "drizzle-orm";
import type { AppDatabase } from "./db/database.js";
import { orgMembers, orgs } from "./db/schema.js";
import { forbidden, notFound } from "./errors.js";

export class Access {
  constructor(
    readonly orgId: string,
    readonly userId: string,
    readonly role: OrgRole,
  ) {}

  get isOwner(): boolean {
    return this.role === "owner";
  }

  /** Owners and admins manage the org: its people, invites and everyone's usage. */
  get isOrgAdmin(): boolean {
    return this.role === "owner" || this.role === "admin";
  }

  requireOwner(): void {
    if (!this.isOwner) throw forbidden();
  }

  requireOrgAdmin(): void {
    if (!this.isOrgAdmin) throw forbidden();
  }
}

/** Returns everyone in the org. */
export function loadOrgPeople(database: AppDatabase, access: Access): Set<string> {
  const everyone = database
    .select({ userId: orgMembers.userId })
    .from(orgMembers)
    .where(eq(orgMembers.orgId, access.orgId))
    .all();
  return new Set(everyone.map(({ userId }) => userId));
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
  return new Access(membership.orgId, userId, membership.role);
}
