/**
 * The daily kit budget on the shared AI keys (server only).
 *
 * The free Gemini quota is per day, and resets at midnight Pacific time. Without a budget, a busy
 * day (or one heavy user) uses it up and every kit after that fails or waits on slow fallbacks.
 * With one, kits past DAILY_KIT_BUDGET are refused at once with the time it resets, and students
 * keep studying the kits they have. Set it to what the quota covers: each kit makes two Gemini
 * calls (writing, then checking the answers), on the two models in turn. On a paid tier, set it
 * from the daily spend you're willing to have.
 *
 * Kits made with a student's own key, and kits served from the cache, don't count. A kit that
 * fails is refunded. Counts live in Redis (process memory without it); if Redis fails, kits are
 * allowed rather than blocked.
 */
import { getRedis } from "./redis";

const KEY_PREFIX = "studyforge:budget";
const ZONE = "America/Los_Angeles";

function envBudget() {
  const n = Number.parseInt(process.env.DAILY_KIT_BUDGET ?? "", 10);
  return Number.isFinite(n) && n > 0 ? n : 400;
}

/** Kits per day on the shared keys. */
export const DAILY_KIT_BUDGET = envBudget();

function pacific(at: number) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: ZONE,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(at)
      .map((p) => [p.type, p.value]),
  );
  return {
    day: `${parts.year}-${parts.month}-${parts.day}`,
    secondsIntoDay: Number(parts.hour) * 3600 + Number(parts.minute) * 60 + Number(parts.second),
  };
}

/** The budget's day (Pacific, like Google's quota), e.g. "2026-12-14". */
export function budgetDay(at = Date.now()) {
  return pacific(at).day;
}

/** Seconds until the budget (and Google's daily quota) resets, at midnight Pacific. */
export function secondsUntilReset(at = Date.now()) {
  return Math.max(60, 24 * 3600 - pacific(at).secondsIntoDay);
}

export type BudgetCheck = { ok: true; refund: () => Promise<void> } | { ok: false; retryAfterSeconds: number };

const memory = new Map<string, number>();

async function add(key: string, by: number): Promise<number> {
  const redis = getRedis();
  if (!redis) {
    const next = (memory.get(key) ?? 0) + by;
    memory.clear(); // only today's count matters
    memory.set(key, next);
    return next;
  }
  const next = await redis.incrby(key, by);
  if (by > 0 && next === by) await redis.expire(key, 2 * 24 * 3600);
  return next;
}

async function read(key: string): Promise<number> {
  const redis = getRedis();
  if (!redis) return memory.get(key) ?? 0;
  return Number((await redis.get<number>(key)) ?? 0);
}

/** Counts one kit against today's budget, with a refund for kits that fail. */
export async function takeBudget(now = Date.now()): Promise<BudgetCheck> {
  const key = `${KEY_PREFIX}:${budgetDay(now)}`;
  try {
    const used = await add(key, 1);
    if (used > DAILY_KIT_BUDGET) {
      await add(key, -1);
      return { ok: false, retryAfterSeconds: secondsUntilReset(now) };
    }
  } catch (error) {
    console.error("[ai-budget] Budget store failed; allowing the kit.", error);
    return { ok: true, refund: async () => {} };
  }
  let refunded = false;
  return {
    ok: true,
    refund: async () => {
      if (refunded) return;
      refunded = true;
      try {
        await add(key, -1);
      } catch (error) {
        console.error("[ai-budget] Refund failed.", error);
      }
    },
  };
}

/** Whether today's budget has room for another kit (doesn't count anything). */
export async function budgetLeft(now = Date.now()): Promise<{ ok: true } | { ok: false; retryAfterSeconds: number }> {
  try {
    const used = await read(`${KEY_PREFIX}:${budgetDay(now)}`);
    return used < DAILY_KIT_BUDGET ? { ok: true } : { ok: false, retryAfterSeconds: secondsUntilReset(now) };
  } catch {
    return { ok: true };
  }
}

/** Kits counted against today's budget so far (for the admin page). */
export async function budgetUsed(now = Date.now()): Promise<number> {
  try {
    return await read(`${KEY_PREFIX}:${budgetDay(now)}`);
  } catch {
    return 0;
  }
}

/** Google's answer when a model's daily quota (not its per-minute one) is used up. */
export function isDailyQuotaError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const e = error as { statusCode?: number; responseBody?: string; message?: string };
  return e.statusCode === 429 && /PerDay/i.test(`${e.responseBody ?? ""} ${e.message ?? ""}`);
}

/** What a student is told when the day's kits are used up (the page shows the local reset time). */
export const BUDGET_MESSAGE =
  "StudyForge has made as many kits today as its free AI allowance covers. Your saved kits all still work.";
