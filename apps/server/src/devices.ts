import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { DeviceSummary } from "@gumball/shared";
import { and, count, desc, eq, inArray, isNotNull, isNull, notExists } from "drizzle-orm";
import type { AppDatabase } from "./db/database.js";
import { deviceCode, deviceShares, devices, orgMembers, pendingDeviceShares, usageBuckets, user } from "./db/schema.js";
import { notFound, RequestError } from "./errors.js";
import { refreshPublicUsage } from "./publicUsage.js";

const TOKEN_PREFIX = "tcd_";
/** Containers and remote machines each need their own, but nobody has this many. */
const MOST_DEVICES = 100;
const SHARED_HISTORY_IN_MILLISECONDS = 30 * 86_400_000;

export interface ShareChoice {
  orgId: string;
  includeHistory: boolean;
}

// Tokens are 256 random bits, so a plain fast hash is enough to protect them at rest.
function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function sharedSince(includeHistory: boolean): Date {
  return new Date(Date.now() - (includeHistory ? SHARED_HISTORY_IN_MILLISECONDS : 0));
}

/** Counts the devices this person can see, which includes unlinked ones that still have usage. */
export function requireRoomForDevice(database: AppDatabase, userId: string): void {
  const stored = database.select({ value: count() }).from(devices).where(eq(devices.userId, userId)).get()!.value;
  if (stored >= MOST_DEVICES && listDevices(database, userId).length >= MOST_DEVICES) {
    throw new RequestError(409, "too_many_devices");
  }
}

/** Creates a device and returns its token, which is never stored or shown again. */
export function createDevice(
  database: AppDatabase,
  userId: string,
  name: string,
  shares: { orgId: string; sharedSince: Date }[],
) {
  requireRoomForDevice(database, userId);
  const token = TOKEN_PREFIX + randomBytes(32).toString("base64url");
  const id = randomUUID();
  database.transaction((transaction) => {
    // Unlinked devices without usage show up nowhere, and logging in repeatedly would pile them up.
    const usage = transaction.select().from(usageBuckets).where(eq(usageBuckets.deviceId, devices.id));
    transaction
      .delete(devices)
      .where(and(eq(devices.userId, userId), isNotNull(devices.revokedAt), notExists(usage)))
      .run();
    transaction
      .insert(devices)
      .values({ id, userId, name, tokenHash: hashToken(token), createdAt: new Date() })
      .run();
    // The person may have left an org since approving the login.
    const memberships = transaction
      .select({ orgId: orgMembers.orgId })
      .from(orgMembers)
      .where(eq(orgMembers.userId, userId))
      .all();
    for (const share of shares) {
      if (!memberships.some(({ orgId }) => orgId === share.orgId)) continue;
      transaction.insert(deviceShares).values({ deviceId: id, userId, ...share }).run();
    }
  });
  return { id, token };
}

export function findActiveDevice(database: AppDatabase, token: string) {
  if (!token.startsWith(TOKEN_PREFIX)) return undefined;
  return database
    .select({ device: devices, accountEmail: user.email })
    .from(devices)
    .innerJoin(user, eq(user.id, devices.userId))
    .where(and(eq(devices.tokenHash, hashToken(token)), isNull(devices.revokedAt)))
    .get();
}

/** Returns false when the device does not exist, is already revoked, or belongs to someone else. */
export function revokeDevice(database: AppDatabase, userId: string, deviceId: string): boolean {
  const result = database
    .update(devices)
    .set({ revokedAt: new Date() })
    .where(and(eq(devices.id, deviceId), eq(devices.userId, userId), isNull(devices.revokedAt)))
    .run();
  return result.changes === 1;
}

export function listDevices(database: AppDatabase, userId: string): DeviceSummary[] {
  const shares = database.select().from(deviceShares).where(eq(deviceShares.userId, userId)).all();
  return database
    .select()
    .from(devices)
    .where(eq(devices.userId, userId))
    .orderBy(desc(devices.createdAt))
    .all()
    .filter(({ id, revokedAt }) => revokedAt === null || shares.some(({ deviceId }) => deviceId === id) || hasUsage(id))
    .map((device) => ({
      id: device.id,
      name: device.name,
      createdAt: device.createdAt.toISOString(),
      lastSyncAt: device.lastSyncAt?.toISOString() ?? null,
      isLinked: device.revokedAt === null,
      sharedWith: shares
        .filter(({ deviceId }) => deviceId === device.id)
        .map((share) => ({ orgId: share.orgId, sharedSince: share.sharedSince.toISOString() })),
    }));

  function hasUsage(deviceId: string): boolean {
    return (
      database.select({ deviceId: usageBuckets.deviceId }).from(usageBuckets).where(eq(usageBuckets.deviceId, deviceId)).get() !==
      undefined
    );
  }
}

/** Removes the device and, through foreign keys, the usage it uploaded and who it was shared with. */
export function deleteDevice(database: AppDatabase, userId: string, deviceId: string): void {
  database.transaction((transaction) => {
    const result = transaction.delete(devices).where(and(eq(devices.id, deviceId), eq(devices.userId, userId))).run();
    if (result.changes === 0) throw notFound();
    refreshPublicUsage(transaction, userId);
  });
}

function requireMembership(database: AppDatabase, userId: string, orgIds: string[]): void {
  const memberships = database
    .select()
    .from(orgMembers)
    .where(and(eq(orgMembers.userId, userId), inArray(orgMembers.orgId, orgIds)))
    .all();
  if (memberships.length !== new Set(orgIds).size) throw notFound();
}

export function shareDevice(
  database: AppDatabase,
  userId: string,
  deviceId: string,
  choice: ShareChoice,
): void {
  const device = database
    .select()
    .from(devices)
    .where(and(eq(devices.id, deviceId), eq(devices.userId, userId), isNull(devices.revokedAt)))
    .get();
  if (!device) throw notFound();
  requireMembership(database, userId, [choice.orgId]);
  const since = sharedSince(choice.includeHistory);
  database
    .insert(deviceShares)
    .values({ deviceId, userId, orgId: choice.orgId, sharedSince: since })
    .onConflictDoUpdate({ target: [deviceShares.deviceId, deviceShares.orgId], set: { sharedSince: since } })
    .run();
}

export function stopSharingDevice(
  database: AppDatabase,
  userId: string,
  deviceId: string,
  orgId: string,
): void {
  const result = database
    .delete(deviceShares)
    .where(
      and(eq(deviceShares.deviceId, deviceId), eq(deviceShares.orgId, orgId), eq(deviceShares.userId, userId)),
    )
    .run();
  if (result.changes === 0) throw notFound();
}

/**
 * Remembers what to share once the collector picks up this login. The code must
 * already be claimed by this user, so nobody can change another person's choice.
 */
export function saveShareChoices(
  database: AppDatabase,
  userId: string,
  userCode: string,
  choices: ShareChoice[],
): void {
  const code = database
    .select()
    .from(deviceCode)
    .where(
      and(eq(deviceCode.userCode, userCode), eq(deviceCode.userId, userId), eq(deviceCode.status, "pending")),
    )
    .get();
  if (!code) throw notFound();
  requireMembership(database, userId, choices.map(({ orgId }) => orgId));
  database.transaction((transaction) => {
    transaction.delete(pendingDeviceShares).where(eq(pendingDeviceShares.deviceCodeId, code.id)).run();
    for (const { orgId, includeHistory } of choices) {
      transaction
        .insert(pendingDeviceShares)
        .values({ deviceCodeId: code.id, orgId, sharedSince: sharedSince(includeHistory) })
        .run();
    }
  });
}

/** Must be read before the code is redeemed, because redeeming deletes it. */
export function loadShareChoices(database: AppDatabase, code: string) {
  return database
    .select({ orgId: pendingDeviceShares.orgId, sharedSince: pendingDeviceShares.sharedSince })
    .from(pendingDeviceShares)
    .innerJoin(deviceCode, eq(deviceCode.id, pendingDeviceShares.deviceCodeId))
    .where(eq(deviceCode.deviceCode, code))
    .all();
}
