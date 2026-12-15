/**
 * Daily counts for the admin overview (server only): how many kits were made, how often the
 * hourly limit was hit, and so on. Just numbers per UTC day, nothing about who did what.
 * Kept in Redis for 400 days; without Redis they're not kept.
 */
import { getRedis } from "./redis";

export const STAT_EVENTS = [
  "kits",
  "kit_failures",
  "limit_hits",
  // Kits refused because the day's kit budget was used up (see lib/ai-budget.ts).
  "budget_hits",
  "questions",
  "shares",
  "signups",
  "feedback",
  // New students (browsers) that started that day, and how many of them came back within a
  // week: counted on the day they started (see lib/came-back.ts).
  "started",
  "came_back",
  // How each fresh kit's answer check went (see lib/ai/verify.ts): by the model that didn't write
  // it, by the writer itself (the other stayed busy), or not at all; and the calls it took.
  "checks_other",
  "checks_self",
  "checks_failed",
  "check_calls",
] as const;
export type StatEvent = (typeof STAT_EVENTS)[number];

const PREFIX = "studyforge:stats";
const KEEP_SECONDS = 400 * 24 * 60 * 60;

export function utcDay(at = Date.now()) {
  return new Date(at).toISOString().slice(0, 10);
}

/** Counts one event today, or on `day`. Never throws: stats must not break the feature being counted. */
export async function countEvent(event: StatEvent, by = 1, day = utcDay()) {
  const redis = getRedis();
  if (!redis) return;
  const key = `${PREFIX}:${day}`;
  try {
    await redis.hincrby(key, event, by);
    await redis.expire(key, KEEP_SECONDS);
  } catch (error) {
    console.warn("[stats] count failed:", error instanceof Error ? error.message : error);
  }
}

/** Per AI model: kits it made, attempts that failed, and seconds students waited on those failures. */
export type ModelStats = { made: number; failed: number; waited: number };
const MODEL_FIELDS = { made: "model:", failed: "failed:", waited: "waited:" } as const;

/**
 * Counts one outcome for an AI model: a kit it made (fresh kits only, not cached ones), or a
 * failed attempt and how long it took, to see how often each model delivers and what the
 * free ones that fail cost in waiting.
 */
export async function countModel(model: string, outcome: { made: true } | { failedAfter: number }) {
  const redis = getRedis();
  if (!redis) return;
  const key = `${PREFIX}:${utcDay()}`;
  try {
    if ("made" in outcome) {
      await redis.hincrby(key, `${MODEL_FIELDS.made}${model}`, 1);
    } else {
      await redis.hincrby(key, `${MODEL_FIELDS.failed}${model}`, 1);
      await redis.hincrby(key, `${MODEL_FIELDS.waited}${model}`, Math.round(outcome.failedAfter));
    }
  } catch (error) {
    console.warn("[stats] count failed:", error instanceof Error ? error.message : error);
  }
}

/** The per-model outcomes in one day's hash. */
export function modelsOf(row: Record<string, unknown>): Record<string, ModelStats> {
  const models: Record<string, ModelStats> = {};
  for (const [field, value] of Object.entries(row)) {
    for (const [stat, prefix] of Object.entries(MODEL_FIELDS) as [keyof ModelStats, string][]) {
      if (!field.startsWith(prefix)) continue;
      const model = field.slice(prefix.length);
      models[model] ??= { made: 0, failed: 0, waited: 0 };
      models[model][stat] = Number(value) || 0;
    }
  }
  return models;
}

/** One day's counts, plus outcomes per AI model. */
export type DayStats = { day: string; models: Record<string, ModelStats> } & Record<StatEvent, number>;

/** The last `days` days, oldest first, with zeros for quiet days. */
export async function readStats(days: number, now = Date.now()): Promise<DayStats[]> {
  const list = Array.from({ length: days }, (_, i) => utcDay(now - (days - 1 - i) * 86_400_000));
  const redis = getRedis();
  const zero = Object.fromEntries(STAT_EVENTS.map((e) => [e, 0])) as Record<StatEvent, number>;
  if (!redis) return list.map((day) => ({ day, ...zero, models: {} }));
  const pipe = redis.pipeline();
  for (const day of list) pipe.hgetall(`${PREFIX}:${day}`);
  const rows = (await pipe.exec()) as (Record<string, unknown> | null)[];
  return list.map((day, i) => {
    const row = rows[i] ?? {};
    const counts = { ...zero };
    for (const e of STAT_EVENTS) counts[e] = Number(row[e] ?? 0) || 0;
    return { day, ...counts, models: modelsOf(row) };
  });
}
