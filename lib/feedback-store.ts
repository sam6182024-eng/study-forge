/**
 * Keeps feedback messages, problem reports and ratings in a capped Redis list, newest first, so
 * `npm run feedback` and the admin page can read them. No IP or other identifying data is stored:
 * a rating carries only an anonymous code (see anonymousStudent) so repeat ratings can be told apart.
 * Without Redis (local dev) entries are only logged.
 */
import { createHash } from "node:crypto";
import type { FeedbackRequest } from "./feedback-events";
import { getRedis } from "./redis";

export const FEEDBACK_KEY = "studyforge:feedback";
const MAX_ENTRIES = 2000;

export type FeedbackEntry = FeedbackRequest & { at: string; student?: string };

/**
 * A short one-way code for whoever sent a rating, made from the browser's random ID or the account
 * ID ("device:..." or "user:..."): the same student gets the same code, and the code can't be turned
 * back into either ID. Requests without one (old pages, only an IP address) get no code.
 */
export function anonymousStudent(limitId: string): string | undefined {
  if (!limitId.startsWith("device:") && !limitId.startsWith("user:")) return undefined;
  return createHash("sha256").update(`studyforge-rating:${limitId}`).digest("base64url").slice(0, 12);
}

export async function saveFeedback(request: FeedbackRequest, student?: string) {
  const entry: FeedbackEntry = { ...request, ...(student ? { student } : {}), at: new Date().toISOString() };
  const redis = getRedis();
  if (!redis) {
    console.info("[feedback] (no Redis, not stored)", JSON.stringify(entry));
    return;
  }
  await redis.lpush(FEEDBACK_KEY, JSON.stringify(entry));
  await redis.ltrim(FEEDBACK_KEY, 0, MAX_ENTRIES - 1);
}
