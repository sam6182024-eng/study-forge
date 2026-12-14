import { rejectBots } from "@/lib/bot-check";
import { pushConfigured, vapidPublicKey } from "@/lib/push";
import { MAX_REMINDER_BODY_BYTES, syncSchema, unsubscribeSchema } from "@/lib/reminder-request";
import { deleteReminder, reminderId, upsertReminder } from "@/lib/reminder-store";
import { describeWait, takeReminder } from "@/lib/visitor-limit";
import { limitKey } from "@/lib/limit-key";

/**
 * Flashcard reminders.
 *   GET    -> the VAPID public key the browser subscribes with
 *   POST   -> turn reminders on, or send a fresh summary of due cards
 *   DELETE -> turn reminders off (deletes the record)
 * See lib/reminder-schedule.ts for what's stored and when reminders go out.
 */

function jsonError(error: string, status: number, retryAfterSeconds: number | null = null) {
  return Response.json(
    { error, code: status === 429 ? "visitor_limit" : "other", retryAfterSeconds },
    { status, headers: retryAfterSeconds ? { "Retry-After": String(retryAfterSeconds) } : undefined },
  );
}

const NOT_SET_UP = "Reminders aren't available right now.";

export function GET() {
  const publicKey = vapidPublicKey();
  if (!pushConfigured() || !publicKey) return jsonError(NOT_SET_UP, 503);
  return Response.json({ publicKey }, { headers: { "Cache-Control": "public, max-age=3600" } });
}

/** Reads and size-checks a JSON body, or returns the error response. */
async function readJson(request: Request): Promise<{ body: unknown } | { error: Response }> {
  const text = await request.text();
  if (text.length > MAX_REMINDER_BODY_BYTES) return { error: jsonError("Request is too large.", 413) };
  try {
    return { body: JSON.parse(text) };
  } catch {
    return { error: jsonError("Request body must be valid JSON.", 400) };
  }
}

async function limited(request: Request) {
  const allowance = await takeReminder(await limitKey(request));
  if (allowance.ok) return null;
  return jsonError(
    `Too many reminder changes this hour. Try again in ${describeWait(allowance.retryAfterSeconds)}.`,
    429,
    allowance.retryAfterSeconds,
  );
}

export async function POST(request: Request) {
  if (!pushConfigured()) return jsonError(NOT_SET_UP, 503);
  const bot = await rejectBots();
  if (bot) return bot;

  const read = await readJson(request);
  if ("error" in read) return read.error;
  const parsed = syncSchema.safeParse(read.body);
  if (!parsed.success) return jsonError("That isn't a valid reminder request.", 400);

  const tooMany = await limited(request);
  if (tooMany) return tooMany;

  try {
    const { plan } = await upsertReminder(parsed.data);
    return Response.json({ next: plan ? { day: plan.day, at: plan.at } : null });
  } catch (error) {
    console.error("[reminders] save failed:", error instanceof Error ? error.message : error);
    return jsonError("Couldn't save your reminder. Please try again.", 503);
  }
}

export async function DELETE(request: Request) {
  const bot = await rejectBots();
  if (bot) return bot;

  const read = await readJson(request);
  if ("error" in read) return read.error;
  const parsed = unsubscribeSchema.safeParse(read.body);
  if (!parsed.success) return jsonError("That isn't a valid reminder request.", 400);

  const tooMany = await limited(request);
  if (tooMany) return tooMany;

  try {
    await deleteReminder(reminderId(parsed.data.endpoint));
    return new Response(null, { status: 204 });
  } catch (error) {
    console.error("[reminders] delete failed:", error instanceof Error ? error.message : error);
    return jsonError("Couldn't turn off reminders. Please try again.", 503);
  }
}
