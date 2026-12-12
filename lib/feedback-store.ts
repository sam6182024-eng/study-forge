/**
 * Keeps feedback messages and problem reports in a capped Redis list, newest first, so
 * `npm run feedback` can read them. No IP or other identifying data is stored.
 * Without Redis (local dev) entries are only logged.
 */
import type { FeedbackRequest } from "./feedback-events";
import { getRedis } from "./redis";

export const FEEDBACK_KEY = "studyforge:feedback";
const MAX_ENTRIES = 2000;

export type FeedbackEntry = FeedbackRequest & { at: string };

export async function saveFeedback(request: FeedbackRequest) {
  const entry: FeedbackEntry = { ...request, at: new Date().toISOString() };
  const redis = getRedis();
  if (!redis) {
    console.info("[feedback] (no Redis, not stored)", JSON.stringify(entry));
    return;
  }
  await redis.lpush(FEEDBACK_KEY, JSON.stringify(entry));
  await redis.ltrim(FEEDBACK_KEY, 0, MAX_ENTRIES - 1);
}
