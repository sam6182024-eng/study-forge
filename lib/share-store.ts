/**
 * Server-only storage for shared kits (read-only public links at /kit/[id]).
 *
 * The id is derived from a SHA-256 of the kit, so sharing the same kit twice
 * gives the same link instead of a second copy. Kits live in Upstash Redis
 * for 180 days after the last share, or in process memory without Redis.
 */
import { createHash } from "node:crypto";
import { getRedis } from "./redis";
import { storedKitSchema, upgradeStoredKit, type StudyKit } from "./schema";

const KEY_PREFIX = "studyforge:share";
const TTL_SECONDS = 180 * 24 * 60 * 60;
const MAX_MEMORY_ENTRIES = 200;

/** 12 base64url characters (72 bits): unguessable, short enough to paste. */
export const SHARE_ID_PATTERN = /^[A-Za-z0-9_-]{12}$/;

// One map for the whole process: in development each route gets its own copy of this module.
const memory = ((globalThis as { studyforgeShares?: Map<string, StudyKit> }).studyforgeShares ??= new Map<
  string,
  StudyKit
>());

export function shareIdFor(kit: StudyKit) {
  return createHash("sha256").update(JSON.stringify(kit)).digest("base64url").slice(0, 12);
}

export async function isShared(id: string) {
  const redis = getRedis();
  return redis ? (await redis.exists(`${KEY_PREFIX}:${id}`)) === 1 : memory.has(id);
}

/** Saves the kit under its id, or refreshes the expiry if it's already shared. */
export async function saveSharedKit(id: string, kit: StudyKit) {
  const redis = getRedis();
  if (redis) {
    await redis.set(`${KEY_PREFIX}:${id}`, kit, { ex: TTL_SECONDS });
    return;
  }
  if (memory.size >= MAX_MEMORY_ENTRIES) {
    const first = memory.keys().next().value;
    if (first !== undefined) memory.delete(first);
  }
  memory.set(id, kit);
}

/** The shared kit, or null if the id is unknown, expired or invalid. */
export async function getSharedKit(id: string): Promise<StudyKit | null> {
  if (!SHARE_ID_PATTERN.test(id)) return null;
  const redis = getRedis();
  const value = redis ? await redis.get<unknown>(`${KEY_PREFIX}:${id}`) : memory.get(id);
  if (!value) return null;
  const parsed = storedKitSchema.safeParse(value);
  return parsed.success ? upgradeStoredKit(parsed.data) : null;
}
