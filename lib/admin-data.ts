/**
 * What /admin shows and does (server only). Every function here is called only after the
 * caller is checked as an admin (app/admin/guard.ts). Nothing here reads what's inside a
 * student's synced kits: accounts show a kit count, never kit content.
 */
import { createHash } from "node:crypto";
import { getDb } from "./db";
import { FEEDBACK_KEY, type FeedbackEntry } from "./feedback-store";
import { getRedis } from "./redis";
import { readStats, type DayStats } from "./stats";
import { summariseRatings, type RatingRecord, type RatingSummary } from "./rating-summary";
import { budgetUsed, DAILY_KIT_BUDGET } from "./ai-budget";

/* ---------------- admin log ---------------- */

export async function logAction(adminEmail: string, action: string, target: string, detail?: string) {
  const db = getDb();
  if (!db) return;
  await db.query("INSERT INTO admin_log (admin_email, action, target, detail) VALUES ($1, $2, $3, $4)", [
    adminEmail,
    action,
    target,
    detail ?? null,
  ]);
}

export type LogEntry = { at: Date; adminEmail: string; action: string; target: string; detail: string | null };

export async function readLog(limit = 100): Promise<LogEntry[]> {
  const db = getDb();
  if (!db) return [];
  const { rows } = await db.query<{ at: Date; admin_email: string; action: string; target: string; detail: string | null }>(
    "SELECT at, admin_email, action, target, detail FROM admin_log ORDER BY at DESC LIMIT $1",
    [limit],
  );
  return rows.map((r) => ({ at: r.at, adminEmail: r.admin_email, action: r.action, target: r.target, detail: r.detail }));
}

/* ---------------- accounts ---------------- */

export type AccountRow = {
  id: string;
  name: string;
  email: string;
  createdAt: Date;
  lastActive: Date | null;
  kits: number;
  banned: boolean;
};

export const ACCOUNTS_PAGE_SIZE = 50;

export async function listAccounts(query: string, page: number): Promise<{ rows: AccountRow[]; total: number }> {
  const db = getDb();
  if (!db) return { rows: [], total: 0 };
  const q = query.trim();
  const where = q ? `WHERE u.name ILIKE $1 OR u.email ILIKE $1` : "";
  const params: unknown[] = q ? [`%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`] : [];
  const total = Number(
    (await db.query<{ n: string }>(`SELECT count(*) AS n FROM "user" u ${where}`, params)).rows[0]?.n ?? 0,
  );
  const { rows } = await db.query<{
    id: string;
    name: string;
    email: string;
    createdAt: Date;
    banned: boolean | null;
    last_active: Date | null;
    kits: string;
  }>(
    `SELECT u.id, u.name, u.email, u."createdAt", u.banned,
       -- Last sign-in activity or kit change, whichever is later (sessions end on sign-out).
       GREATEST(
         (SELECT max(s."updatedAt") FROM session s WHERE s."userId" = u.id),
         (SELECT to_timestamp(max(k.changed) / 1000.0) FROM study_kit k WHERE k.user_id = u.id)
       ) AS last_active,
       (SELECT count(*) FROM study_kit k WHERE k.user_id = u.id AND NOT k.deleted) AS kits
     FROM "user" u ${where}
     ORDER BY u."createdAt" DESC
     LIMIT ${ACCOUNTS_PAGE_SIZE} OFFSET ${Math.max(0, page) * ACCOUNTS_PAGE_SIZE}`,
    params,
  );
  return {
    total,
    rows: rows.map((r) => ({
      id: r.id,
      name: r.name,
      email: r.email,
      createdAt: r.createdAt,
      lastActive: r.last_active,
      kits: Number(r.kits),
      banned: Boolean(r.banned),
    })),
  };
}

export async function accountEmail(id: string) {
  const db = getDb();
  if (!db) return null;
  const { rows } = await db.query<{ email: string }>('SELECT email FROM "user" WHERE id = $1', [id]);
  return rows[0]?.email ?? null;
}

/** Blocks or unblocks an account. Blocking also signs it out everywhere. */
export async function setBanned(id: string, banned: boolean) {
  const db = getDb();
  if (!db) throw new Error("No database");
  await db.query('UPDATE "user" SET banned = $2, "updatedAt" = now() WHERE id = $1', [id, banned]);
  if (banned) await db.query('DELETE FROM session WHERE "userId" = $1', [id]);
}

/** Deletes an account, its sign-in records and its synced kits. */
export async function deleteAccountById(id: string) {
  const db = getDb();
  if (!db) throw new Error("No database");
  await db.query('DELETE FROM session WHERE "userId" = $1', [id]);
  await db.query('DELETE FROM account WHERE "userId" = $1', [id]);
  await db.query('DELETE FROM "user" WHERE id = $1', [id]); // study_kit rows cascade
}

/* ---------------- feedback ---------------- */

const FEEDBACK_STATUS_KEY = "studyforge:feedback:status";
export type FeedbackStatus = "new" | "read" | "handled";
export type FeedbackItem = FeedbackEntry & { id: string; status: FeedbackStatus };

function feedbackId(raw: string) {
  return createHash("sha256").update(raw).digest("base64url").slice(0, 16);
}

async function rawFeedback(limit: number) {
  const redis = getRedis();
  if (!redis) return [];
  const list = await redis.lrange<unknown>(FEEDBACK_KEY, 0, limit - 1);
  return list.map((value) => {
    // Upstash hands back parsed JSON; turning it back into text gives the stored string.
    const raw = typeof value === "string" ? value : JSON.stringify(value);
    const entry = (typeof value === "string" ? JSON.parse(value) : value) as FeedbackEntry;
    return { raw, entry, id: feedbackId(raw) };
  });
}

export async function listFeedback(limit = 300): Promise<{ items: FeedbackItem[]; total: number }> {
  const redis = getRedis();
  if (!redis) return { items: [], total: 0 };
  const [entries, statuses, total] = await Promise.all([
    rawFeedback(limit),
    redis.hgetall<Record<string, FeedbackStatus>>(FEEDBACK_STATUS_KEY),
    redis.llen(FEEDBACK_KEY),
  ]);
  return {
    total,
    items: entries.map(({ entry, id }) => ({ ...entry, id, status: statuses?.[id] ?? "new" })),
  };
}

/** Totals of the 1-5 ratings among everything kept (the newest 2,000 feedback entries). */
export async function ratingSummary(): Promise<RatingSummary> {
  const ratings = (await rawFeedback(2000))
    .map((e) => e.entry)
    .filter((e): e is FeedbackEntry & RatingRecord => e.type === "rating");
  return summariseRatings(ratings);
}

export async function setFeedbackStatus(id: string, status: FeedbackStatus) {
  const redis = getRedis();
  if (!redis) return;
  if (status === "new") await redis.hdel(FEEDBACK_STATUS_KEY, id);
  else await redis.hset(FEEDBACK_STATUS_KEY, { [id]: status });
}

/** Deletes one feedback message or report. Returns whether it was found. */
export async function deleteFeedback(id: string) {
  const redis = getRedis();
  if (!redis) return false;
  const match = (await rawFeedback(2000)).find((e) => e.id === id);
  if (!match) return false;
  await redis.lrem(FEEDBACK_KEY, 1, match.raw);
  await redis.hdel(FEEDBACK_STATUS_KEY, id);
  return true;
}

/* ---------------- shared links ---------------- */

const SHARE_PREFIX = "studyforge:share:";
const SHARE_TTL_SECONDS = 180 * 24 * 60 * 60;
export type ShareRow = { id: string; title: string; cards: number; lastShared: Date | null };

/** Recent share links (newest first), up to `limit`. */
export async function listShares(limit = 200): Promise<{ rows: ShareRow[]; total: number }> {
  const redis = getRedis();
  if (!redis) return { rows: [], total: 0 };
  const keys: string[] = [];
  let cursor: string | number = 0;
  do {
    const [next, batch]: [string | number, string[]] = await redis.scan(cursor, { match: `${SHARE_PREFIX}*`, count: 500 });
    keys.push(...batch);
    cursor = next;
  } while (String(cursor) !== "0" && keys.length < 5000);

  const pipe = redis.pipeline();
  for (const key of keys) {
    pipe.get(key);
    pipe.ttl(key);
  }
  const results = keys.length ? ((await pipe.exec()) as unknown[]) : [];
  const rows: ShareRow[] = keys.map((key, i) => {
    const kit = results[i * 2] as { title?: string; flashcards?: unknown[] } | null;
    const ttl = Number(results[i * 2 + 1]);
    return {
      id: key.slice(SHARE_PREFIX.length),
      title: typeof kit?.title === "string" ? kit.title : "(unreadable)",
      cards: Array.isArray(kit?.flashcards) ? kit.flashcards.length : 0,
      lastShared: ttl > 0 ? new Date(Date.now() - (SHARE_TTL_SECONDS - ttl) * 1000) : null,
    };
  });
  rows.sort((a, b) => (b.lastShared?.getTime() ?? 0) - (a.lastShared?.getTime() ?? 0));
  return { rows: rows.slice(0, limit), total: keys.length };
}

export async function deleteShare(id: string) {
  const redis = getRedis();
  if (!redis) return false;
  return (await redis.del(`${SHARE_PREFIX}${id}`)) === 1;
}

/* ---------------- overview ---------------- */

export type Overview = {
  accounts: { total: number; newThisWeek: number; activeThisWeek: number; syncedKits: number } | null;
  feedbackNew: number;
  feedbackTotal: number;
  remindersPlanned: number;
  /** Kits counted against today's budget so far (Pacific day, see lib/ai-budget.ts), and the budget. */
  budget: { used: number; total: number };
  days: DayStats[];
};

export async function overview(): Promise<Overview> {
  const db = getDb();
  const redis = getRedis();
  const [accounts, feedback, remindersPlanned, days, budgetToday] = await Promise.all([
    db
      ? db
          .query<{ total: string; new_week: string; active_week: string; kits: string }>(
            `SELECT
               (SELECT count(*) FROM "user") AS total,
               (SELECT count(*) FROM "user" WHERE "createdAt" > now() - interval '7 days') AS new_week,
               (SELECT count(*) FROM (
                  SELECT "userId" FROM session WHERE "updatedAt" > now() - interval '7 days'
                  UNION
                  SELECT user_id FROM study_kit WHERE changed > (extract(epoch FROM now() - interval '7 days') * 1000)
                ) active) AS active_week,
               (SELECT count(*) FROM study_kit WHERE NOT deleted) AS kits`,
          )
          .then(({ rows }) => ({
            total: Number(rows[0].total),
            newThisWeek: Number(rows[0].new_week),
            activeThisWeek: Number(rows[0].active_week),
            syncedKits: Number(rows[0].kits),
          }))
      : Promise.resolve(null),
    listFeedback(2000),
    redis ? redis.zcard("studyforge:reminders:next") : Promise.resolve(0),
    readStats(14),
    budgetUsed(),
  ]);
  return {
    accounts,
    // Ratings without a comment aren't in the to-do list, so they aren't "new" either.
    feedbackNew: feedback.items.filter((f) => f.status === "new" && (f.type !== "rating" || f.comment)).length,
    feedbackTotal: feedback.total,
    remindersPlanned,
    budget: { used: budgetToday, total: DAILY_KIT_BUDGET },
    days,
  };
}
