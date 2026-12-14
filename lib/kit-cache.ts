/**
 * Server-only cache of generated kits, keyed by a SHA-256 of the input, so the
 * same notes at the same detail level never cost a second AI call.
 *
 * Lives in Upstash Redis (shared by every instance, 30-day expiry), or this
 * process's memory when Redis isn't configured. Cache failures never block
 * generation: a read error counts as a miss and a write error is ignored.
 */
import { createHash } from "node:crypto";
import { getRedis } from "./redis";
import {
  NO_KIT_OPTIONS,
  storedKitSchema,
  upgradeStoredKit,
  type DetailLevel,
  type KitOptions,
  type StudyKit,
} from "./schema";

/** Bump when the kit format or prompt changes, so old cached kits aren't served. */
// v3: kits are cached after their answers are double-checked (lib/ai/verify.ts); older ones weren't.
const CACHE_VERSION = "v3";
const KEY_PREFIX = "studyforge:kitcache";
const TTL_SECONDS = 30 * 24 * 60 * 60;
const MAX_MEMORY_ENTRIES = 100;

const memory = new Map<string, StudyKit>();

/** Trimmed, lowercased, whitespace collapsed: cosmetic differences hit the same entry. */
export function normaliseText(text: string) {
  return text.trim().toLowerCase().replace(/\s+/g, " ");
}

function sha256(input: string) {
  return createHash("sha256").update(input).digest("hex");
}

/**
 * The part of a cache key for the kit's style and focus. Empty without them, so
 * kits made the usual way keep the keys they always had.
 */
function optionsKey({ styles, focus }: KitOptions) {
  if (!styles.length && !focus) return "";
  return `+${styles.join(",")}+${normaliseText(focus)}`;
}

/** Cache key for pasted or extracted text. */
export function textCacheKey(text: string, detail: DetailLevel, options: KitOptions = NO_KIT_OPTIONS) {
  return sha256(`${CACHE_VERSION}|text|${detail}${optionsKey(options)}|${normaliseText(text)}`);
}

/**
 * Cache key for uploaded files, from the SHA-256 hashes Google computed for
 * them (so a client can't claim someone else's hash). Null if any is missing.
 */
export function filesCacheKey(
  fileHashes: (string | undefined)[],
  detail: DetailLevel,
  options: KitOptions = NO_KIT_OPTIONS,
) {
  if (fileHashes.length === 0 || fileHashes.some((h) => !h)) return null;
  return sha256(`${CACHE_VERSION}|files|${detail}${optionsKey(options)}|${[...fileHashes].sort().join(",")}`);
}

export async function getCachedKit(hash: string): Promise<StudyKit | null> {
  const key = `${KEY_PREFIX}:${hash}`;
  try {
    const redis = getRedis();
    const value = redis ? await redis.get<unknown>(key) : memory.get(key);
    if (!value) return null;
    const parsed = storedKitSchema.safeParse(value);
    return parsed.success ? upgradeStoredKit(parsed.data) : null;
  } catch (error) {
    console.error("[kit-cache] Read failed; treating as a miss.", error);
    return null;
  }
}

export async function setCachedKit(hash: string, kit: StudyKit) {
  const key = `${KEY_PREFIX}:${hash}`;
  try {
    const redis = getRedis();
    if (redis) {
      await redis.set(key, kit, { ex: TTL_SECONDS });
    } else {
      if (memory.size >= MAX_MEMORY_ENTRIES) {
        const first = memory.keys().next().value;
        if (first !== undefined) memory.delete(first);
      }
      memory.set(key, kit);
    }
  } catch (error) {
    console.error("[kit-cache] Write failed.", error);
  }
}
