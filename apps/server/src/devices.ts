import { createHash, randomBytes, randomUUID } from "node:crypto";
import { and, desc, eq, isNull } from "drizzle-orm";
import type { AppDatabase } from "./db/database.js";
import { devices, user } from "./db/schema.js";

const TOKEN_PREFIX = "tcd_";

// Tokens are 256 random bits, so a plain fast hash is enough to protect them at rest.
function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Creates a device and returns its token, which is never stored or shown again. */
export function createDevice(database: AppDatabase, userId: string, name: string) {
  const token = TOKEN_PREFIX + randomBytes(32).toString("base64url");
  const id = randomUUID();
  database
    .insert(devices)
    .values({ id, userId, name, tokenHash: hashToken(token), createdAt: new Date() })
    .run();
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

export function listActiveDevices(database: AppDatabase, userId: string) {
  return database
    .select()
    .from(devices)
    .where(and(eq(devices.userId, userId), isNull(devices.revokedAt)))
    .orderBy(desc(devices.createdAt))
    .all();
}
