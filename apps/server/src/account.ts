// What people can do with everything stored about them: take it with them, or erase it.
import { and, eq, ne } from "drizzle-orm";
import type { AppDatabase } from "./db/database.js";
import { deviceCode, groupMembers, groups, orgMembers, orgs, usageBuckets, user } from "./db/schema.js";
import { listDevices } from "./devices.js";
import { RequestError } from "./errors.js";

export function exportAccount(database: AppDatabase, userId: string) {
  const { name, email, hostedDomain, createdAt } = database.select().from(user).where(eq(user.id, userId)).get()!;
  const subgroups = database
    .select({ orgId: groupMembers.orgId, name: groups.name, role: groupMembers.role })
    .from(groupMembers)
    .innerJoin(groups, eq(groups.id, groupMembers.groupId))
    .where(eq(groupMembers.userId, userId))
    .all();
  return {
    exportedAt: new Date(),
    account: { name, email, hostedDomain, createdAt },
    groups: database
      .select({
        id: orgs.id, name: orgs.name, role: orgMembers.role, nickname: orgMembers.nickname, joinedAt: orgMembers.joinedAt,
      })
      .from(orgMembers)
      .innerJoin(orgs, eq(orgs.id, orgMembers.orgId))
      .where(eq(orgMembers.userId, userId))
      .all()
      .map((org) => ({
        ...org,
        subgroups: subgroups.filter(({ orgId }) => orgId === org.id).map(({ name, role }) => ({ name, role })),
      })),
    devices: listDevices(database, userId),
    usage: database
      .select()
      .from(usageBuckets)
      .where(eq(usageBuckets.userId, userId))
      .orderBy(usageBuckets.hour)
      .all()
      .map(({ userId: _, ...bucket }) => bucket),
  };
}

/** Also deletes top-level groups that would be left without anyone in them. */
export function deleteAccount(database: AppDatabase, userId: string): void {
  database.transaction((transaction) => {
    const owned = transaction
      .select({ orgId: orgMembers.orgId })
      .from(orgMembers)
      .where(and(eq(orgMembers.userId, userId), eq(orgMembers.role, "owner")))
      .all();
    for (const { orgId } of owned) {
      const others = transaction
        .select({ role: orgMembers.role })
        .from(orgMembers)
        .where(and(eq(orgMembers.orgId, orgId), ne(orgMembers.userId, userId)))
        .all();
      if (others.length === 0) transaction.delete(orgs).where(eq(orgs.id, orgId)).run();
      else if (!others.some(({ role }) => role === "owner")) throw new RequestError(409, "last_owner");
    }
    // This table belongs to Better Auth and has no foreign key to the user.
    transaction.delete(deviceCode).where(eq(deviceCode.userId, userId)).run();
    transaction.delete(user).where(eq(user.id, userId)).run();
  });
}
