import { pushConfigured, sendPush } from "@/lib/push";
import { dayIn, reminderMessage } from "@/lib/reminder-schedule";
import { claimDueReminders, deleteReminder, saveReminder } from "@/lib/reminder-store";
import { getDb } from "@/lib/db";

/**
 * Sends the flashcard reminders that are due. Vercel runs it every hour (the
 * "flashcard-reminders" schedule in vercel.json; on Hobby within 15 minutes of the hour) and
 * sends CRON_SECRET as a bearer token, so nobody else can trigger it.
 */

/** Reminders processed per run; the rest wait for the next hour. */
const BATCH = 500;
/** Pushes sent at once. */
const CONCURRENCY = 10;
/** After an outage, a reminder this late is skipped rather than sent at an odd hour. */
const STALE_MS = 12 * 60 * 60 * 1000;

async function run(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }
  if (!pushConfigured()) return Response.json({ error: "VAPID keys are not set" }, { status: 503 });

  const now = Date.now();
  const due = await claimDueReminders(now, BATCH);
  const counts = { sent: 0, gone: 0, failed: 0, skipped: 0 };

  let next = 0;
  async function worker() {
    while (next < due.length) {
      const { id, at, record } = due[next++];
      try {
        const day = record.nextDay ?? dayIn(record.tz, at);
        const message = now - at > STALE_MS ? null : reminderMessage(record.entries, day);
        if (!message) {
          counts.skipped++;
          await saveReminder(id, record, now);
          continue;
        }
        const result = await sendPush(record.subscription, { ...message, tag: "due-cards" });
        if (result === "gone") {
          // The student turned notifications off or uninstalled: forget the device.
          counts.gone++;
          await deleteReminder(id);
        } else {
          counts[result]++;
          // After a failure, try again on the next day with cards due rather than every hour.
          await saveReminder(id, { ...record, lastSentDay: day }, now);
        }
      } catch (error) {
        counts.failed++;
        console.error("[reminders] run failed for one record:", error instanceof Error ? error.message : error);
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, due.length) }, worker));

  await tidyAccounts();
  console.info("[reminders]", JSON.stringify({ claimed: due.length, ...counts }));
  return Response.json({ claimed: due.length, ...counts });
}

/**
 * Hourly housekeeping for accounts, riding on this job: deletes expired sign-in sessions (with
 * their IP address and browser) and old sign-in rate-limit counters, as the Privacy page says.
 */
async function tidyAccounts() {
  const db = getDb();
  if (!db) return;
  try {
    await db.query(`DELETE FROM session WHERE "expiresAt" < now()`);
    await db.query(`DELETE FROM "rateLimit" WHERE "lastRequest" < $1`, [Date.now() - 24 * 60 * 60 * 1000]);
  } catch (error) {
    console.warn("[accounts] tidy failed:", error instanceof Error ? error.message : error);
  }
}

export const GET = run;
export const POST = run;
