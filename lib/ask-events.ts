/** Shared by the /api/ask route and the browser. */

export const ASK_STREAM_TYPE = "application/x-ndjson";
export const MAX_QUESTION_CHARS = 500;

/** "notes": answered only from the kit. "general": general knowledge, asked for when the notes fall short. */
export const ASK_MODES = ["notes", "general"] as const;
export type AskMode = (typeof ASK_MODES)[number];

/** A notes-only answer that says the notes don't cover (all or part of) the question. */
export function notesFallShort(answer: string) {
  return /your notes don['’]t cover/i.test(answer);
}

/** Events in the streamed answer, one JSON object per line. */
export type AskStreamEvent =
  | { type: "delta"; text: string }
  /** The provider failed partway: the text so far is discarded. */
  | { type: "reset" }
  | { type: "done" }
  | { type: "error"; status: number; error: string; code?: string; retryAfterSeconds?: number | null };
