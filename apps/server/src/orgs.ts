// Changes to orgs, members and invites. Every function that acts inside
// an org takes an Access, so nothing here runs without a permission check.
import { randomInt } from "node:crypto";
import type {
  InviteCode,
  InvitePreview,
  Me,
  OrgDetails,
  OrgMember,
  OrgRole,
} from "@gumball/shared";
import { and, count, eq, gt, ne, sql } from "drizzle-orm";
import { loadOrgPeople, type Access } from "./access.js";
import type { AppDatabase } from "./db/database.js";
import { deviceShares, inviteCodes, orgMembers, orgs, user } from "./db/schema.js";
import { notFound, RequestError } from "./errors.js";
import { listFeatures, requireFeature } from "./features.js";

const DAY_IN_MILLISECONDS = 86_400_000;
/** Groups one person can own. Being a member of more is fine. */
const MOST_OWNED_GROUPS = 20;
const ID_CHARACTERS = "abcdefghijklmnopqrstuvwxyz0123456789";

const pickRandomly = (characters: string, length: number) =>
  Array.from({ length }, () => characters[randomInt(characters.length)]).join("");

/** Orgs appear in links, so their IDs are shorter and easier on the eye than a UUID. */
const createId = () => pickRandomly(ID_CHARACTERS, 24);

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
  const owned = database
    .select({ value: count() })
    .from(orgMembers)
    .where(and(eq(orgMembers.userId, ownerId), eq(orgMembers.role, "owner")))
    .get()!.value;
  if (owned >= MOST_OWNED_GROUPS) throw new RequestError(409, "too_many_groups");
  if (input.address) requireFreeAddress(database, input.address);
  const id = createId();
  const now = new Date();
  database.transaction((transaction) => {
    transaction.insert(orgs).values({ id, ...input, createdAt: now }).run();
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
  return {
    id: org.id,
    name: org.name,
    address: org.address,
    role: access.role,
    allowedDomain: org.allowedDomain,
    timezone: org.timezone,
    showsIndividuals: org.showsIndividuals,
    anonymizesPeople: org.anonymizesPeople,
    memberCount: loadOrgPeople(database, access).size,
    canManage: access.isOrgAdmin,
    myNickname: me.nickname,
  };
}

export function updateOrg(
  database: AppDatabase,
  access: Access,
  me: SignedInUser,
  { allowDomainJoin, ...changes }: {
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
  if ([...Object.values(changes), allowedDomain].every((value) => value === undefined)) return;
  database.update(orgs).set({ ...changes, allowedDomain }).where(eq(orgs.id, access.orgId)).run();
}

/**
 * Memberships, invites and sharing go with it. Everyone's usage stays,
 * because it belongs to the people and not to the group.
 */
export function deleteOrg(database: AppDatabase, access: Access, confirmedName: string): void {
  access.requireOwner();
  const org = database.select().from(orgs).where(eq(orgs.id, access.orgId)).get()!;
  if (confirmedName !== org.name) throw new RequestError(400, "name_mismatch");
  database.delete(orgs).where(eq(orgs.id, access.orgId)).run();
}

// ---- Org members

/** Only for owners and admins. */
export function listOrgMembers(database: AppDatabase, access: Access): OrgMember[] {
  access.requireOrgAdmin();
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

/**
 * Anyone may leave. Admins remove members, and only owners remove admins and owners.
 * Removing someone also ends the invite code, which they could use to come back.
 */
export function removeOrgMember(database: AppDatabase, access: Access, userId: string): void {
  if (userId !== access.userId) access.requireOrgAdmin();
  const role = orgRoleOf(database, access.orgId, userId);
  if (userId !== access.userId && role !== "member") access.requireOwner();
  if (role === "owner") requireAnotherOwner(database, access.orgId);
  database.transaction((transaction) => {
    transaction
      .delete(orgMembers)
      .where(and(eq(orgMembers.orgId, access.orgId), eq(orgMembers.userId, userId)))
      .run();
    // A new one is made the next time a manager looks.
    if (userId !== access.userId) transaction.delete(inviteCodes).where(eq(inviteCodes.orgId, access.orgId)).run();
  });
}

// ---- Invites

/** Without I, L, O, 0 and 1, which are easily mistaken for each other. */
const CODE_CHARACTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const CODE_LENGTH = 8;
const CODE_LIFETIME_IN_MILLISECONDS = 7 * DAY_IN_MILLISECONDS;

const isActive = () => gt(inviteCodes.expiresAt, new Date());

const describeInvite = ({ code, expiresAt }: typeof inviteCodes.$inferSelect): InviteCode => ({
  code: `${code.slice(0, CODE_LENGTH / 2)}-${code.slice(CODE_LENGTH / 2)}`,
  expiresAt: expiresAt.toISOString(),
});

/** Makes a new code. The org's previous one stops working at once. */
export function replaceInvite(database: AppDatabase, access: Access): InviteCode {
  access.requireOrgAdmin();
  const invite = {
    code: pickRandomly(CODE_CHARACTERS, CODE_LENGTH),
    expiresAt: new Date(Date.now() + CODE_LIFETIME_IN_MILLISECONDS),
  };
  const saved = database
    .insert(inviteCodes)
    .values({ orgId: access.orgId, ...invite })
    .onConflictDoUpdate({ target: inviteCodes.orgId, set: invite })
    .returning()
    .get();
  return describeInvite(saved);
}

/** Returns the current code, or a new one if there is none or it has expired. */
export function ensureInvite(database: AppDatabase, access: Access): InviteCode {
  access.requireOrgAdmin();
  const current = database
    .select()
    .from(inviteCodes)
    .where(and(eq(inviteCodes.orgId, access.orgId), isActive()))
    .get();
  return current ? describeInvite(current) : replaceInvite(database, access);
}

/** Accepts the code in any case, with or without the dash. */
function findInvite(database: AppDatabase, code: string): { orgId: string; orgName: string } {
  const found = database
    .select({ orgId: orgs.id, orgName: orgs.name })
    .from(inviteCodes)
    .innerJoin(orgs, eq(orgs.id, inviteCodes.orgId))
    .where(and(eq(inviteCodes.code, code.toUpperCase().replace(/[^A-Z0-9]/g, "")), isActive()))
    .get();
  if (!found) throw new RequestError(404, "invite_not_valid");
  return found;
}

export function previewInvite(database: AppDatabase, code: string): InvitePreview {
  return { orgName: findInvite(database, code).orgName };
}

export function acceptInvite(database: AppDatabase, code: string, userId: string): { orgId: string } {
  const { orgId } = findInvite(database, code);
  database
    .insert(orgMembers)
    .values({ orgId, userId, role: "member", joinedAt: new Date() })
    // Someone who is already in the org keeps their role.
    .onConflictDoNothing()
    .run();
  return { orgId };
}
