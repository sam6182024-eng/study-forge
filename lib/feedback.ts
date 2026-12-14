import type { FeedbackRequest } from "./feedback-events";
import { deviceHeaders } from "./device-id";

/** Sends a Feedback message or problem report. Throws an Error with a readable message. */
export async function sendFeedback(request: FeedbackRequest) {
  let res: Response;
  try {
    res = await fetch("/api/feedback", {
      method: "POST",
      headers: { "content-type": "application/json", ...deviceHeaders() },
      body: JSON.stringify(request),
    });
  } catch {
    throw new Error("Couldn't reach StudyForge. Check your connection and try again.");
  }
  if (!res.ok) {
    const data = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new Error(data?.error ?? "Couldn't send that right now. Please try again.");
  }
}
