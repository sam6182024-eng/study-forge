/**
 * Per-visitor rate limiting for the shared Gemini key (server only).
 *
 * Sliding one-hour window per IP, kept in this server process's memory. That
 * is enough for a single `next start` process. It resets on restart, and on
 * Vercel each function instance keeps its own count, so treat it as a
 * speed bump there; a shared store (e.g. Redis) would make it exact.
 *
 * Requests made with the visitor's own Gemini key are not limited: they spend
 * the visitor's quota, not yours.
 */

const WINDOW_MS = 60 * 60 * 1000;
const MAX_TRACKED_VISITORS = 10_000;

function envLimit(name: string, fallback: number) {
  const n = Number.parseInt(process.env[name] ?? "", 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

/** Kits per visitor per hour on the shared key. */
export const KITS_PER_HOUR = envLimit("RATE_LIMIT_KITS_PER_HOUR", 5);
/** Upload sessions per visitor per hour (guards Google file storage). */
export const UPLOADS_PER_HOUR = envLimit("RATE_LIMIT_UPLOADS_PER_HOUR", 60);

type Bucket = Map<string, number[]>;
const kits: Bucket = new Map();
const uploads: Bucket = new Map();

/** Best-effort client IP. Behind Vercel or another proxy this is the real client. */
export function visitorId(request: Request) {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || request.headers.get("x-real-ip") || "local";
}

function recent(bucket: Bucket, id: string, now: number) {
  const hits = (bucket.get(id) ?? []).filter((t) => now - t < WINDOW_MS);
  if (hits.length) bucket.set(id, hits);
  else bucket.delete(id);
  return hits;
}

function remember(bucket: Bucket, id: string, now: number) {
  if (!bucket.has(id) && bucket.size >= MAX_TRACKED_VISITORS) {
    // Forget the visitor seen longest ago (Map keeps insertion order).
    const oldest = bucket.keys().next().value;
    if (oldest !== undefined) bucket.delete(oldest);
  }
  bucket.set(id, [...recent(bucket, id, now), now]);
}

export type LimitCheck = { ok: true } | { ok: false; retryAfterSeconds: number; limit: number };

function check(bucket: Bucket, id: string, limit: number): LimitCheck {
  const now = Date.now();
  const hits = recent(bucket, id, now);
  if (hits.length < limit) return { ok: true };
  // Free again once the oldest hit in the window falls out of it.
  return { ok: false, limit, retryAfterSeconds: Math.ceil((hits[0] + WINDOW_MS - now) / 1000) };
}

/** Whether this visitor may generate another kit (doesn't count anything). */
export function checkKitAllowance(id: string) {
  return check(kits, id, KITS_PER_HOUR);
}

/**
 * Counts one generation. Returns a refund function for when the attempt
 * fails for reasons that aren't the visitor's (Gemini rate limit or outage).
 */
export function chargeKit(id: string) {
  const now = Date.now();
  remember(kits, id, now);
  let refunded = false;
  return () => {
    // One refund per charge, even if called twice.
    if (refunded) return;
    refunded = true;
    const hits = kits.get(id);
    const i = hits?.lastIndexOf(now) ?? -1;
    if (hits && i !== -1) hits.splice(i, 1);
  };
}

/** Checks and counts one upload session. */
export function takeUpload(id: string): LimitCheck {
  const result = check(uploads, id, UPLOADS_PER_HOUR);
  if (result.ok) remember(uploads, id, Date.now());
  return result;
}

export function describeWait(seconds: number) {
  const minutes = Math.ceil(seconds / 60);
  return minutes <= 1 ? "about a minute" : `${minutes} minutes`;
}

export function kitCount(n: number) {
  return `${n} study kit${n === 1 ? "" : "s"}`;
}
