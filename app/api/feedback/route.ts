import { rejectBots } from "@/lib/bot-check";
import { feedbackRequestSchema } from "@/lib/feedback-events";
import { anonymousStudent, saveFeedback } from "@/lib/feedback-store";
import { countEvent } from "@/lib/stats";
import { describeWait, takeFeedback } from "@/lib/visitor-limit";
import { limitKey } from "@/lib/limit-key";

const MAX_BODY_BYTES = 32 * 1024;

function jsonError(error: string, status: number, retryAfterSeconds: number | null = null) {
  return Response.json(
    { error, code: status === 429 ? "visitor_limit" : "other", retryAfterSeconds },
    { status, headers: retryAfterSeconds ? { "Retry-After": String(retryAfterSeconds) } : undefined },
  );
}

/** Stores a Feedback message, a 1-5 rating, or a report about a wrong or confusing card or question. */
export async function POST(request: Request) {
  const bot = await rejectBots();
  if (bot) return bot;

  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) return jsonError("That message is too long.", 413);

  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return jsonError("Request body must be valid JSON.", 400);
  }
  const parsed = feedbackRequestSchema.safeParse(body);
  if (!parsed.success) return jsonError("That message couldn't be read. Please try again.", 400);

  const identity = await limitKey(request);
  const allowance = await takeFeedback(identity);
  if (!allowance.ok) {
    return jsonError(
      `Thanks for all the feedback! You can send more in ${describeWait(allowance.retryAfterSeconds)}.`,
      429,
      allowance.retryAfterSeconds,
    );
  }

  try {
    await saveFeedback(parsed.data, parsed.data.type === "rating" ? anonymousStudent(identity.id) : undefined);
    void countEvent("feedback");
  } catch (error) {
    console.error("[feedback]", error instanceof Error ? error.message : error);
    return jsonError("Couldn't send that right now. Please try again.", 503);
  }
  return Response.json({ ok: true });
}
