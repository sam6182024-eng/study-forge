/**
 * Daily counts for the admin overview (server only): how many kits were made, how often the
 * hourly limit was hit, and so on. Just numbers per UTC day, nothing about who did what.
 * Kept in Redis for 400 days; without Redis they're not kept.
 */
import { getRedis } from "./redis";

export const STAT_EVENTS = ["kits", "kit_failures", "limit_hits", "questions", "shares", "signups", "feedback"] as const;
export type StatEvent = (typeof STAT_EVENTS)[number];

const PREFIX = "studyforge:stats";
const KEEP_SECONDS = 400 * 24 * 60 * 60;

export function utcDay(at = Date.now()) {
  return new Date(at).toISOString().slice(0, 10);
}

/** Counts one event today. Never throws: stats must not break the feature being counted. */
export async function countEvent(event: StatEvent, by = 1) {
  const redis = getRedis();
  if (!redis) return;
  const key = `${PREFIX}:${utcDay()}`;
  try {
    await redis.hincrby(key, event, by);
    await redis.expire(key, KEEP_SECONDS);
  } catch (error) {
    console.warn("[stats] count failed:", error instanceof Error ? error.message : error);
  }
}

export type DayStats = { day: string } & Record<StatEvent, number>;

/** The last `days` days, oldest first, with zeros for quiet days. */
export async function readStats(days: number, now = Date.now()): Promise<DayStats[]> {
  const list = Array.from({ length: days }, (_, i) => utcDay(now - (days - 1 - i) * 86_400_000));
  const redis = getRedis();
  const zero = Object.fromEntries(STAT_EVENTS.map((e) => [e, 0])) as Record<StatEvent, number>;
  if (!redis) return list.map((day) => ({ day, ...zero }));
  const pipe = redis.pipeline();
  for (const day of list) pipe.hgetall(`${PREFIX}:${day}`);
  const rows = (await pipe.exec()) as (Record<string, unknown> | null)[];
  return list.map((day, i) => {
    const row = rows[i] ?? {};
    const counts = { ...zero };
    for (const e of STAT_EVENTS) counts[e] = Number(row[e] ?? 0) || 0;
    return { day, ...counts };
  });
}
