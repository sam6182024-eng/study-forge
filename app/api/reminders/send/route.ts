import { pushConfigured, sendPush } from "@/lib/push";
import { dayIn, reminderMessage } from "@/lib/reminder-schedule";
import { claimDueReminders, deleteReminder, saveReminder } from "@/lib/reminder-store";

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

  console.info("[reminders]", JSON.stringify({ claimed: due.length, ...counts }));
  return Response.json({ claimed: due.length, ...counts });
}

export const GET = run;
export const POST = run;
