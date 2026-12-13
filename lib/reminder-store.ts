/**
 * Server-only storage for flashcard reminders.
 *
 * One record per push subscription (a browser on a device), keyed by a hash of its endpoint, plus
 * a sorted set of record ids scored by when their next reminder is due, so the hourly job reads
 * only what's ready. Records expire 90 days after the browser last synced, so devices that stop
 * using StudyForge drop out on their own. Without Redis (local dev) it keeps them in memory.
 */
import { createHash } from "node:crypto";
import { getRedis } from "./redis";
import { nextReminder, type DueEntry } from "./reminder-schedule";

const RECORD_PREFIX = "studyforge:reminder";
const QUEUE_KEY = "studyforge:reminders:next";
export const RECORD_TTL_SECONDS = 90 * 24 * 60 * 60;

export type PushSubscriptionJSON = { endpoint: string; keys: { p256dh: string; auth: string } };

export type ReminderRecord = {
  subscription: PushSubscriptionJSON;
  /** Local hour to send at, 0-23. */
  hour: number;
  /** IANA time zone, e.g. "Asia/Dubai". */
  tz: string;
  entries: DueEntry[];
  /** Local day the last reminder went out, so there's at most one a day. */
  lastSentDay: string | null;
  /** Local day the next reminder is planned for (set when queued). */
  nextDay: string | null;
};

export function reminderId(endpoint: string) {
  return createHash("sha256").update(endpoint).digest("base64url").slice(0, 22);
}

const memoryRecords = new Map<string, ReminderRecord>();
const memoryQueue = new Map<string, number>();

async function readRecord(id: string): Promise<ReminderRecord | null> {
  const redis = getRedis();
  if (!redis) return memoryRecords.get(id) ?? null;
  return (await redis.get<ReminderRecord>(`${RECORD_PREFIX}:${id}`)) ?? null;
}

async function writeRecord(id: string, record: ReminderRecord) {
  const redis = getRedis();
  if (!redis) memoryRecords.set(id, record);
  else await redis.set(`${RECORD_PREFIX}:${id}`, record, { ex: RECORD_TTL_SECONDS });
}

async function queue(id: string, at: number | null) {
  const redis = getRedis();
  if (!redis) {
    if (at === null) memoryQueue.delete(id);
    else memoryQueue.set(id, at);
    return;
  }
  if (at === null) await redis.zrem(QUEUE_KEY, id);
  else await redis.zadd(QUEUE_KEY, { score: at, member: id });
}

/** Plans the record's next reminder (or none) and saves it. */
export async function saveReminder(id: string, record: ReminderRecord, now = Date.now()) {
  const plan = nextReminder({ ...record, now });
  const next = { ...record, nextDay: plan?.day ?? null };
  await writeRecord(id, next);
  await queue(id, plan?.at ?? null);
  return plan;
}

/**
 * A browser turned reminders on or sent a fresh summary. Keeps lastSentDay from the stored
 * record, so re-syncing never causes a second reminder on the same day.
 */
export async function upsertReminder(
  record: Omit<ReminderRecord, "lastSentDay" | "nextDay">,
  now = Date.now(),
) {
  const id = reminderId(record.subscription.endpoint);
  const existing = await readRecord(id);
  const plan = await saveReminder(id, { ...record, lastSentDay: existing?.lastSentDay ?? null, nextDay: null }, now);
  return { id, plan };
}

export async function deleteReminder(id: string) {
  const redis = getRedis();
  if (!redis) {
    memoryRecords.delete(id);
    memoryQueue.delete(id);
    return;
  }
  await redis.del(`${RECORD_PREFIX}:${id}`);
  await redis.zrem(QUEUE_KEY, id);
}

/**
 * Takes up to `limit` reminders that are due, removing each from the queue as it's claimed, so
 * two overlapping runs never send the same one. Returns their ids, records and planned times.
 */
export async function claimDueReminders(now: number, limit: number) {
  const redis = getRedis();
  let ids: string[];
  if (!redis) {
    ids = [...memoryQueue.entries()].filter(([, at]) => at <= now).map(([id]) => id).slice(0, limit);
  } else {
    ids = await redis.zrange<string[]>(QUEUE_KEY, 0, now, { byScore: true, offset: 0, count: limit });
  }
  const claimed: { id: string; at: number; record: ReminderRecord }[] = [];
  for (const id of ids) {
    let at: number | null;
    if (!redis) {
      at = memoryQueue.get(id) ?? null;
      memoryQueue.delete(id);
    } else {
      at = await redis.zscore(QUEUE_KEY, id);
      // zrem returns 1 only for the run that removed it: that run owns this reminder.
      if ((await redis.zrem(QUEUE_KEY, id)) !== 1) continue;
    }
    const record = await readRecord(id);
    if (record && at !== null) claimed.push({ id, at, record });
  }
  return claimed;
}

/** For tests and local checks: the planned time of a record, or null. */
export async function queuedAt(id: string) {
  const redis = getRedis();
  if (!redis) return memoryQueue.get(id) ?? null;
  return redis.zscore(QUEUE_KEY, id);
}
