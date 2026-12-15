import type { FeedbackInput } from "./feedback-events";
import { deviceHeaders } from "./device-id";

/** A failed send. `retryable` is false when the server read it and refused it (sending again won't help). */
export class FeedbackError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
  ) {
    super(message);
  }
}

/** Sends a Feedback message, rating or problem report. Throws a FeedbackError with a readable message. */
export async function sendFeedback(request: FeedbackInput) {
  let res: Response;
  try {
    res = await fetch("/api/feedback", {
      method: "POST",
      headers: { "content-type": "application/json", ...deviceHeaders() },
      body: JSON.stringify(request),
    });
  } catch {
    throw new FeedbackError("Couldn't reach StudyForge. Check your connection and try again.", true);
  }
  if (!res.ok) {
    const data = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new FeedbackError(
      data?.error ?? "Couldn't send that right now. Please try again.",
      res.status === 429 || res.status >= 500,
    );
  }
}
