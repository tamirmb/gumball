// Changes to orgs, groups, members and invites. Every function that acts inside
// an org takes an Access, so nothing here runs without a permission check.
import { createHash, randomBytes, randomInt, randomUUID } from "node:crypto";
import type {
  GroupMember,
  GroupRole,
  InvitePreview,
  InviteSummary,
  Me,
  OrgDetails,
  OrgMember,
  OrgRole,
} from "@tokencount/shared";
import { and, count, eq, gt, isNull, ne, sql } from "drizzle-orm";
import { loadGroupPeople, withDescendants, type Access, type Group } from "./access.js";
import type { AppDatabase } from "./db/database.js";
import { deviceShares, groupMembers, groups, invites, orgMembers, orgs, user } from "./db/schema.js";
import { forbidden, notFound, RequestError } from "./errors.js";
import { listFeatures, requireFeature } from "./features.js";

const DAY_IN_MILLISECONDS = 86_400_000;
const ROOT_GROUP_NAME = "Everyone";
const ID_CHARACTERS = "abcdefghijklmnopqrstuvwxyz0123456789";

/** Orgs and groups appear in links, so their IDs are shorter and easier on the eye than a UUID. */
const createId = () => Array.from({ length: 24 }, () => ID_CHARACTERS[randomInt(ID_CHARACTERS.length)]).join("");

export interface SignedInUser {
  id: string;
  email: string;
  hostedDomain?: string | null;
}

// ---- Orgs

export function describeMe(database: AppDatabase, me: SignedInUser, canCreateOrg: boolean): Me {
  const mine = database
    .select({ id: orgs.id, name: orgs.name, role: orgMembers.role })
    .from(orgMembers)
    .innerJoin(orgs, eq(orgs.id, orgMembers.orgId))
    .where(eq(orgMembers.userId, me.id))
    .orderBy(orgs.name)
    .all();
  const matching = me.hostedDomain
    ? database
        .select({ id: orgs.id, name: orgs.name })
        .from(orgs)
        .where(eq(orgs.allowedDomain, me.hostedDomain))
        .all()
    : [];
  const joinableOrgs = matching.filter(({ id }) => !mine.some((org) => org.id === id));
  return { canCreateOrg, features: listFeatures(me), orgs: mine, joinableOrgs };
}

function requireFreeAddress(database: AppDatabase, address: string, ignoredId?: string): void {
  const holder = database.select({ id: orgs.id }).from(orgs).where(eq(orgs.address, address)).get();
  if (holder && holder.id !== ignoredId) throw new RequestError(409, "address_taken");
}

export function createOrg(
  database: AppDatabase,
  ownerId: string,
  input: { name: string; address?: string; timezone?: string },
): { id: string } {
  if (input.address) requireFreeAddress(database, input.address);
  const id = createId();
  const now = new Date();
  database.transaction((transaction) => {
    transaction.insert(orgs).values({ id, ...input, createdAt: now }).run();
    transaction.insert(groups).values({ id: createId(), orgId: id, name: ROOT_GROUP_NAME }).run();
    transaction.insert(orgMembers).values({ orgId: id, userId: ownerId, role: "owner", joinedAt: now }).run();
  });
  return { id };
}

export function joinOrgByDomain(database: AppDatabase, orgId: string, me: SignedInUser): void {
  const org = database.select().from(orgs).where(eq(orgs.id, orgId)).get();
  if (!org?.allowedDomain || org.allowedDomain !== me.hostedDomain) throw notFound();
  database
    .insert(orgMembers)
    .values({ orgId, userId: me.id, role: "member", joinedAt: new Date() })
    .onConflictDoNothing()
    .run();
}

export function describeOrg(database: AppDatabase, access: Access): OrgDetails {
  const org = database.select().from(orgs).where(eq(orgs.id, access.orgId)).get()!;
  const me = database
    .select({ nickname: orgMembers.nickname })
    .from(orgMembers)
    .where(and(eq(orgMembers.orgId, access.orgId), eq(orgMembers.userId, access.userId)))
    .get()!;
  const peopleIn = loadGroupPeople(database, access);
  return {
    id: org.id,
    name: org.name,
    address: org.address,
    role: access.role,
    allowedDomain: org.allowedDomain,
    timezone: org.timezone,
    showsIndividuals: org.showsIndividuals,
    myNickname: me.nickname,
    groups: access.groups
      .map((group) => ({
        id: group.id,
        parentId: group.parentId,
        // The root group stands for the whole org, so it carries the org's name.
        name: group.parentId === null ? org.name : group.name,
        allowSelfJoin: group.allowSelfJoin,
        anonymizesPeople: group.anonymizesPeople,
        memberCount: peopleIn(group).size,
        myRole: access.groupRoles.get(group.id) ?? null,
        canManage: access.canManage(group.id),
      }))
      .sort((left, right) => left.name.localeCompare(right.name)),
  };
}

export function updateOrg(
  database: AppDatabase,
  access: Access,
  me: SignedInUser,
  { allowDomainJoin, anonymizesPeople, ...changes }: {
    name?: string;
    /** Null removes the address. Links that used the old one stop working. */
    address?: string | null;
    allowDomainJoin?: boolean;
    timezone?: string;
    showsIndividuals?: boolean;
    anonymizesPeople?: boolean;
  },
): void {
  access.requireOwner();
  // Owners can only open the org to a domain Google has confirmed they belong to.
  if (allowDomainJoin && !me.hostedDomain) throw new RequestError(400, "no_workspace_domain");
  if (changes.address) {
    requireFeature(me, "customAddress");
    requireFreeAddress(database, changes.address, access.orgId);
  }
  const allowedDomain =
    allowDomainJoin === undefined ? undefined : allowDomainJoin ? me.hostedDomain : null;
  // Stored on the root group, like the setting of any other group.
  if (anonymizesPeople !== undefined) {
    database.update(groups).set({ anonymizesPeople }).where(and(eq(groups.orgId, access.orgId), isNull(groups.parentId))).run();
  }
  if ([...Object.values(changes), allowedDomain].every((value) => value === undefined)) return;
  database.update(orgs).set({ ...changes, allowedDomain }).where(eq(orgs.id, access.orgId)).run();
}

/**
 * Subgroups, memberships, invites and sharing go with it. Everyone's usage stays,
 * because it belongs to the people and not to the group.
 */
export function deleteOrg(database: AppDatabase, access: Access, confirmedName: string): void {
  access.requireOwner();
  const org = database.select().from(orgs).where(eq(orgs.id, access.orgId)).get()!;
  if (confirmedName !== org.name) throw new RequestError(400, "name_mismatch");
  database.delete(orgs).where(eq(orgs.id, access.orgId)).run();
}

// ---- Org members

/** Only for people who manage at least one group, who need it to add people to their groups. */
export function listOrgMembers(database: AppDatabase, access: Access): OrgMember[] {
  if (!access.managesAnyGroup) throw forbidden();
  const members = database
    .select({
      userId: user.id,
      name: user.name,
      email: user.email,
      role: orgMembers.role,
      isSharing: sql<number>`EXISTS (
        SELECT 1 FROM ${deviceShares}
        WHERE ${deviceShares.orgId} = ${orgMembers.orgId} AND ${deviceShares.userId} = ${orgMembers.userId}
      )`,
    })
    .from(orgMembers)
    .innerJoin(user, eq(user.id, orgMembers.userId))
    .where(eq(orgMembers.orgId, access.orgId))
    .orderBy(user.name)
    .all();
  return members.map(({ isSharing, ...member }) => ({ ...member, isSharing: Boolean(isSharing) }));
}

function orgRoleOf(database: AppDatabase, orgId: string, userId: string): OrgRole {
  const member = database
    .select({ role: orgMembers.role })
    .from(orgMembers)
    .where(and(eq(orgMembers.orgId, orgId), eq(orgMembers.userId, userId)))
    .get();
  if (!member) throw notFound();
  return member.role;
}

/** People choose their own nickname. It must not look like someone else in the org. */
export function setNickname(database: AppDatabase, access: Access, nickname: string | null): void {
  const others = database
    .select({ name: user.name, nickname: orgMembers.nickname })
    .from(orgMembers)
    .innerJoin(user, eq(user.id, orgMembers.userId))
    .where(and(eq(orgMembers.orgId, access.orgId), ne(orgMembers.userId, access.userId)))
    .all();
  const wanted = nickname?.toLowerCase();
  if (wanted && others.some((other) => [other.name, other.nickname].some((taken) => taken?.toLowerCase() === wanted))) {
    throw new RequestError(409, "nickname_taken");
  }
  database
    .update(orgMembers)
    .set({ nickname })
    .where(and(eq(orgMembers.orgId, access.orgId), eq(orgMembers.userId, access.userId)))
    .run();
}

/** An org without an owner could never be managed again. */
function requireAnotherOwner(database: AppDatabase, orgId: string): void {
  const owners = database
    .select({ value: count() })
    .from(orgMembers)
    .where(and(eq(orgMembers.orgId, orgId), eq(orgMembers.role, "owner")))
    .get()!.value;
  if (owners < 2) throw new RequestError(409, "last_owner");
}

export function setOrgRole(database: AppDatabase, access: Access, userId: string, role: OrgRole): void {
  access.requireOwner();
  if (orgRoleOf(database, access.orgId, userId) === "owner" && role !== "owner") {
    requireAnotherOwner(database, access.orgId);
  }
  database
    .update(orgMembers)
    .set({ role })
    .where(and(eq(orgMembers.orgId, access.orgId), eq(orgMembers.userId, userId)))
    .run();
}

/** Anyone may leave. Admins remove members, and only owners remove admins and owners. */
export function removeOrgMember(database: AppDatabase, access: Access, userId: string): void {
  if (userId !== access.userId) access.requireOrgAdmin();
  const role = orgRoleOf(database, access.orgId, userId);
  if (userId !== access.userId && role !== "member") access.requireOwner();
  if (role === "owner") requireAnotherOwner(database, access.orgId);
  database
    .delete(orgMembers)
    .where(and(eq(orgMembers.orgId, access.orgId), eq(orgMembers.userId, userId)))
    .run();
}

// ---- Groups

function requireFreeName(access: Access, parentId: string, name: string, ignoredId?: string): void {
  const isTaken = access.groups.some(
    (group) =>
      group.id !== ignoredId &&
      group.parentId === parentId &&
      group.name.toLowerCase() === name.toLowerCase(),
  );
  if (isTaken) throw new RequestError(409, "name_taken");
}

function requireNotRoot(group: Group): asserts group is Group & { parentId: string } {
  if (group.parentId === null) throw new RequestError(400, "root_group");
}

export function createGroup(
  database: AppDatabase,
  access: Access,
  input: { name: string; parentId: string },
): { id: string } {
  access.managedGroup(input.parentId);
  requireFreeName(access, input.parentId, input.name);
  const id = createId();
  database.insert(groups).values({ id, orgId: access.orgId, ...input }).run();
  return { id };
}

export function updateGroup(
  database: AppDatabase,
  access: Access,
  groupId: string,
  changes: { name?: string; allowSelfJoin?: boolean; anonymizesPeople?: boolean; parentId?: string },
): void {
  const group = access.managedGroup(groupId);
  requireNotRoot(group);
  const parentId = changes.parentId ?? group.parentId;
  if (parentId !== group.parentId) {
    // Moving changes who manages the group, so group admins cannot do it.
    access.requireOrgAdmin();
    access.group(parentId);
    if (withDescendants(access.groups, [groupId]).has(parentId)) {
      throw new RequestError(400, "group_inside_itself");
    }
  }
  const name = changes.name ?? group.name;
  requireFreeName(access, parentId, name, groupId);
  database
    .update(groups)
    .set({
      name,
      parentId,
      allowSelfJoin: changes.allowSelfJoin ?? group.allowSelfJoin,
      anonymizesPeople: changes.anonymizesPeople ?? group.anonymizesPeople,
    })
    .where(eq(groups.id, groupId))
    .run();
}

export function deleteGroup(database: AppDatabase, access: Access, groupId: string): void {
  const group = access.group(groupId);
  requireNotRoot(group);
  // Managing the parent is required, so group admins cannot delete their own group.
  access.managedGroup(group.parentId);
  if (access.groups.some(({ parentId }) => parentId === groupId)) {
    throw new RequestError(409, "has_subgroups");
  }
  database.delete(groups).where(eq(groups.id, groupId)).run();
}

export function listGroupMembers(database: AppDatabase, access: Access, groupId: string): GroupMember[] {
  requireNotRoot(access.managedGroup(groupId));
  return database
    .select({ userId: user.id, name: user.name, role: groupMembers.role })
    .from(groupMembers)
    .innerJoin(user, eq(user.id, groupMembers.userId))
    .where(eq(groupMembers.groupId, groupId))
    .orderBy(user.name)
    .all();
}

export function setGroupMember(
  database: AppDatabase,
  access: Access,
  groupId: string,
  userId: string,
  role: GroupRole,
): void {
  requireNotRoot(access.managedGroup(groupId));
  orgRoleOf(database, access.orgId, userId);
  database
    .insert(groupMembers)
    .values({ orgId: access.orgId, groupId, userId, role })
    .onConflictDoUpdate({ target: [groupMembers.groupId, groupMembers.userId], set: { role } })
    .run();
}

export function joinGroup(database: AppDatabase, access: Access, groupId: string): void {
  const group = access.group(groupId);
  requireNotRoot(group);
  if (!group.allowSelfJoin) throw forbidden();
  database
    .insert(groupMembers)
    .values({ orgId: access.orgId, groupId, userId: access.userId, role: "member" })
    .onConflictDoNothing()
    .run();
}

/** Group managers remove anyone. People may leave only groups they could rejoin. */
export function removeGroupMember(
  database: AppDatabase,
  access: Access,
  groupId: string,
  userId: string,
): void {
  const group = access.group(groupId);
  const isLeaving = userId === access.userId && group.allowSelfJoin;
  if (!isLeaving) access.managedGroup(groupId);
  const result = database
    .delete(groupMembers)
    .where(and(eq(groupMembers.groupId, groupId), eq(groupMembers.userId, userId)))
    .run();
  if (result.changes === 0) throw notFound();
}

// ---- Invites

const hashInvite = (token: string) => createHash("sha256").update(token).digest("hex");

/** Matches only invites that can still be used. */
const isUsable = () => and(gt(invites.expiresAt, new Date()), gt(invites.remainingUses, 0));

export function createInvite(
  database: AppDatabase,
  access: Access,
  input: { groupId: string; expiresInDays: number; maxUses: number },
): { token: string } {
  access.managedGroup(input.groupId);
  const token = randomBytes(24).toString("base64url");
  database
    .insert(invites)
    .values({
      id: randomUUID(),
      orgId: access.orgId,
      groupId: input.groupId,
      tokenHash: hashInvite(token),
      expiresAt: new Date(Date.now() + input.expiresInDays * DAY_IN_MILLISECONDS),
      remainingUses: input.maxUses,
    })
    .run();
  return { token };
}

export function listInvites(database: AppDatabase, access: Access): InviteSummary[] {
  return database
    .select()
    .from(invites)
    .where(and(eq(invites.orgId, access.orgId), isUsable()))
    .orderBy(invites.expiresAt)
    .all()
    .filter(({ groupId }) => access.canManage(groupId))
    .map(({ id, groupId, expiresAt, remainingUses }) => ({
      id,
      groupId,
      expiresAt: expiresAt.toISOString(),
      remainingUses,
    }));
}

export function deleteInvite(database: AppDatabase, access: Access, inviteId: string): void {
  const invite = database
    .select()
    .from(invites)
    .where(and(eq(invites.id, inviteId), eq(invites.orgId, access.orgId)))
    .get();
  if (!invite) throw notFound();
  access.managedGroup(invite.groupId);
  database.delete(invites).where(eq(invites.id, inviteId)).run();
}

function findInvite(database: AppDatabase, token: string) {
  const found = database
    .select({ invite: invites, group: groups, orgName: orgs.name })
    .from(invites)
    .innerJoin(groups, eq(groups.id, invites.groupId))
    .innerJoin(orgs, eq(orgs.id, invites.orgId))
    .where(and(eq(invites.tokenHash, hashInvite(token)), isUsable()))
    .get();
  if (!found) throw new RequestError(404, "invite_not_valid");
  return found;
}

export function previewInvite(database: AppDatabase, token: string): InvitePreview {
  const { group, orgName } = findInvite(database, token);
  return { orgName, groupName: group.parentId === null ? null : group.name };
}

export function acceptInvite(database: AppDatabase, token: string, userId: string): { orgId: string } {
  const { invite, group } = findInvite(database, token);
  database.transaction((transaction) => {
    let added = transaction
      .insert(orgMembers)
      .values({ orgId: invite.orgId, userId, role: "member", joinedAt: new Date() })
      .onConflictDoNothing()
      .run().changes;
    if (group.parentId !== null) {
      added += transaction
        .insert(groupMembers)
        .values({ orgId: invite.orgId, groupId: group.id, userId, role: "member" })
        .onConflictDoNothing()
        .run().changes;
    }
    // Opening the link again must not use up a place.
    if (added === 0) return;
    transaction
      .update(invites)
      .set({ remainingUses: sql`${invites.remainingUses} - 1` })
      .where(eq(invites.id, invite.id))
      .run();
  });
  return { orgId: invite.orgId };
}
