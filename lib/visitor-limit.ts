/**
 * Per-visitor rate limiting for the shared Gemini key (server only).
 *
 * Sliding one-hour window per IP. Counts live in Upstash Redis, so every
 * server instance (including each Vercel function instance) sees the same
 * numbers and they survive restarts. Each counter is a sorted set of
 * timestamps, updated by one Lua script so parallel requests can't both
 * squeeze through the last slot.
 *
 * Without Redis credentials (e.g. local dev) it falls back to this process's
 * memory. If Redis can't be reached it lets the request through rather than
 * take the whole app down.
 *
 * Requests made with the visitor's own Gemini key are not limited: they spend
 * the visitor's quota, not yours.
 */
import type { Redis } from "@upstash/redis";
import { getRedis } from "./redis";

const WINDOW_MS = 60 * 60 * 1000;
const KEY_PREFIX = "studyforge:rl";

function envLimit(name: string, fallback: number) {
  const n = Number.parseInt(process.env[name] ?? "", 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

/** Kits per visitor per hour on the shared key. */
export const KITS_PER_HOUR = envLimit("RATE_LIMIT_KITS_PER_HOUR", 6);
/** Upload sessions per visitor per hour (guards Google file storage). */
export const UPLOADS_PER_HOUR = envLimit("RATE_LIMIT_UPLOADS_PER_HOUR", 60);
/** Questions to "Ask your kit" per visitor per hour on the shared keys. Each is a short AI answer. */
export const QUESTIONS_PER_HOUR = envLimit("RATE_LIMIT_QUESTIONS_PER_HOUR", 30);
/** New share links per visitor per hour (guards Redis storage). */
export const SHARES_PER_HOUR = envLimit("RATE_LIMIT_SHARES_PER_HOUR", 20);
/** Feedback messages and problem reports per visitor per hour (guards Redis storage). */
export const FEEDBACK_PER_HOUR = envLimit("RATE_LIMIT_FEEDBACK_PER_HOUR", 30);
/** Reminder syncs per visitor per hour (one per app open or close is normal; guards Redis storage). */
export const REMINDER_CHANGES_PER_HOUR = envLimit("RATE_LIMIT_REMINDERS_PER_HOUR", 60);
/** "Came back" counts per IP per hour: two per student at most, but a whole school can share one IP. */
export const VISITS_PER_HOUR = envLimit("RATE_LIMIT_VISITS_PER_HOUR", 300);

/** Best-effort client IP. Behind Vercel or another proxy this is the real client. */
export function visitorId(request: Request) {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || request.headers.get("x-real-ip") || "local";
}

// ---------------------------------------------------------------------------
// Storage: Redis when configured, process memory otherwise.

type HitResult = { allowed: boolean; oldest: number };

interface Store {
  /**
   * Drops hits older than the window, then, if fewer than `limit` remain,
   * records `member` (unless null) and allows. Otherwise reports the oldest hit.
   */
  hit(key: string, now: number, limit: number, member: string | null): Promise<HitResult>;
  remove(key: string, member: string): Promise<void>;
}

const HIT_SCRIPT = `
local key = KEYS[1]
local now = tonumber(ARGV[1])
local window = tonumber(ARGV[2])
local limit = tonumber(ARGV[3])
local member = ARGV[4]
redis.call('ZREMRANGEBYSCORE', key, '-inf', now - window)
if redis.call('ZCARD', key) < limit then
  if member ~= '' then
    redis.call('ZADD', key, now, member)
    redis.call('PEXPIRE', key, window)
  end
  return {1, 0}
end
local oldest = redis.call('ZRANGE', key, 0, 0, 'WITHSCORES')
return {0, tonumber(oldest[2])}
`;

function redisStore(redis: Redis): Store {
  const script = redis.createScript<[number, number]>(HIT_SCRIPT);
  return {
    async hit(key, now, limit, member) {
      const [allowed, oldest] = await script.exec([key], [
        String(now),
        String(WINDOW_MS),
        String(limit),
        member ?? "",
      ]);
      return { allowed: allowed === 1, oldest: Number(oldest) };
    },
    async remove(key, member) {
      await redis.zrem(key, member);
    },
  };
}

const MAX_TRACKED_VISITORS = 10_000;

function memoryStore(): Store {
  const buckets = new Map<string, { at: number; member: string }[]>();
  return {
    async hit(key, now, limit, member) {
      const hits = (buckets.get(key) ?? []).filter((h) => now - h.at < WINDOW_MS);
      if (hits.length >= limit) {
        buckets.set(key, hits);
        return { allowed: false, oldest: hits[0].at };
      }
      if (member !== null) {
        if (!buckets.has(key) && buckets.size >= MAX_TRACKED_VISITORS) {
          // Forget the visitor seen longest ago (Map keeps insertion order).
          const first = buckets.keys().next().value;
          if (first !== undefined) buckets.delete(first);
        }
        hits.push({ at: now, member });
      }
      if (hits.length) buckets.set(key, hits);
      else buckets.delete(key);
      return { allowed: true, oldest: 0 };
    },
    async remove(key, member) {
      const hits = buckets.get(key);
      const i = hits?.findIndex((h) => h.member === member) ?? -1;
      if (hits && i !== -1) hits.splice(i, 1);
    },
  };
}

let store: Store | null = null;

function getStore(): Store {
  if (store) return store;
  const redis = getRedis();
  if (redis) {
    store = redisStore(redis);
  } else {
    if (process.env.NODE_ENV === "production") {
      console.warn(
        "[visitor-limit] No Upstash Redis configured; using per-process memory, so limits aren't shared between instances.",
      );
    }
    store = memoryStore();
  }
  return store;
}

// ---------------------------------------------------------------------------
// Limits.

export type LimitCheck = { ok: true } | { ok: false; retryAfterSeconds: number; limit: number };

async function limit(
  kind: "kit" | "upload" | "share" | "question" | "feedback" | "reminder" | "visit",
  id: string,
  max: number,
  record: boolean,
) {
  const key = `${KEY_PREFIX}:${kind}:${id}`;
  const now = Date.now();
  const member = record ? `${now}:${crypto.randomUUID()}` : null;
  try {
    const { allowed, oldest } = await getStore().hit(key, now, max, member);
    const check: LimitCheck = allowed
      ? { ok: true }
      : // Free again once the oldest hit in the window falls out of it.
        { ok: false, limit: max, retryAfterSeconds: Math.max(1, Math.ceil((oldest + WINDOW_MS - now) / 1000)) };
    return { check, key, member: allowed ? member : null };
  } catch (error) {
    // Fail open: a Redis outage shouldn't stop people studying.
    console.error("[visitor-limit] Rate limit store failed; allowing request.", error);
    return { check: { ok: true } as LimitCheck, key, member: null };
  }
}

/** Whether this visitor may generate another kit (doesn't count anything). */
export async function checkKitAllowance(id: string): Promise<LimitCheck> {
  return (await limit("kit", id, KITS_PER_HOUR, false)).check;
}

/**
 * Checks and counts one generation in a single step. When allowed, also returns
 * a refund for attempts that fail for reasons that aren't the visitor's
 * (Gemini rate limit or outage).
 */
export function takeKit(id: string) {
  return takeRefundable("kit", id, KITS_PER_HOUR);
}

/** Checks and counts one question to a kit, with a refund for answers that fail. */
export function takeQuestion(id: string) {
  return takeRefundable("question", id, QUESTIONS_PER_HOUR);
}

async function takeRefundable(
  kind: "kit" | "question",
  id: string,
  max: number,
): Promise<LimitCheck & { refund?: () => Promise<void> }> {
  const { check, key, member } = await limit(kind, id, max, true);
  if (!check.ok || !member) return check;
  let refunded = false;
  return {
    ...check,
    refund: async () => {
      // One refund per charge, even if called twice.
      if (refunded) return;
      refunded = true;
      try {
        await getStore().remove(key, member);
      } catch (error) {
        console.error("[visitor-limit] Refund failed.", error);
      }
    },
  };
}

/** Checks and counts one upload session. */
export async function takeUpload(id: string): Promise<LimitCheck> {
  return (await limit("upload", id, UPLOADS_PER_HOUR, true)).check;
}

/** Checks and counts one feedback message or problem report. */
export async function takeFeedback(id: string): Promise<LimitCheck> {
  return (await limit("feedback", id, FEEDBACK_PER_HOUR, true)).check;
}

/** Checks and counts one new share link. */
export async function takeShare(id: string): Promise<LimitCheck> {
  return (await limit("share", id, SHARES_PER_HOUR, true)).check;
}

/** Checks and counts one "started" or "came back" signal. */
export async function takeVisit(id: string): Promise<LimitCheck> {
  return (await limit("visit", id, VISITS_PER_HOUR, true)).check;
}

/** Checks and counts one change to flashcard reminders (turning them on or off, or a sync). */
export async function takeReminder(id: string): Promise<LimitCheck> {
  return (await limit("reminder", id, REMINDER_CHANGES_PER_HOUR, true)).check;
}

export function describeWait(seconds: number) {
  const minutes = Math.ceil(seconds / 60);
  return minutes <= 1 ? "about a minute" : `${minutes} minutes`;
}

export function kitCount(n: number) {
  return `${n} study kit${n === 1 ? "" : "s"}`;
}
