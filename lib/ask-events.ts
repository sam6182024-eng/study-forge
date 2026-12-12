/** Shared by the /api/ask route and the browser. */

export const ASK_STREAM_TYPE = "application/x-ndjson";
export const MAX_QUESTION_CHARS = 500;

/** Events in the streamed answer, one JSON object per line. */
export type AskStreamEvent =
  | { type: "delta"; text: string }
  /** The provider failed partway: the text so far is discarded. */
  | { type: "reset" }
  | { type: "done" }
  | { type: "error"; status: number; error: string; code?: string; retryAfterSeconds?: number | null };
