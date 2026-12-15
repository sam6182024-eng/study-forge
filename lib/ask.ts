import type { StudyKit } from "./schema";
import { ApiError, errorFrom, headers } from "./upload";
import { ASK_STREAM_TYPE, type AskMode, type AskStreamEvent } from "./ask-events";

export type AskRequest = { kit: StudyKit; question: string; focus?: string; mode?: AskMode };

/**
 * Asks a question about a kit. `onText` gets the whole answer so far each
 * time more arrives ("" when the server switched provider and started over).
 * Resolves with the finished answer.
 */
export async function askKit(
  request: AskRequest,
  onText: (textSoFar: string) => void,
  userKey: string | null,
): Promise<string> {
  let res: Response;
  try {
    res = await fetch("/api/ask", { method: "POST", headers: headers(userKey), body: JSON.stringify(request) });
  } catch {
    throw new ApiError("Couldn't reach StudyForge. Check your connection and try again.", 0, "other", null);
  }
  if (!res.ok) throw await errorFrom(res);
  if (!res.body || !res.headers.get("content-type")?.includes(ASK_STREAM_TYPE)) {
    // Cached answers come back whole.
    const json = (await res.json().catch(() => null)) as { answer?: string } | null;
    if (!json?.answer) throw new ApiError("No answer came back. Please try again.", 502, "other", null);
    onText(json.answer);
    return json.answer;
  }

  const dropped = () => new ApiError("The connection dropped before the answer finished.", 0, "overloaded", null);
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let answer = "";
  try {
    for (;;) {
      const { value, done } = await reader.read();
      buffer += decoder.decode(value, { stream: !done });
      const lines = buffer.split("\n");
      buffer = done ? "" : (lines.pop() ?? "");
      for (const line of lines) {
        if (!line.trim()) continue;
        const event = JSON.parse(line) as AskStreamEvent;
        if (event.type === "delta") answer += event.text;
        else if (event.type === "reset") answer = "";
        else if (event.type === "done") return answer;
        else if (event.type === "error") {
          throw new ApiError(event.error, event.status, (event.code as ApiError["code"]) ?? "other", event.retryAfterSeconds ?? null);
        }
        onText(answer);
      }
      if (done) throw dropped();
    }
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw dropped();
  } finally {
    reader.cancel().catch(() => {});
  }
}
