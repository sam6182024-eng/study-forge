/** Shared between the API routes and the browser. */

export const MAX_AUTO_RETRIES = 3;

/** Header the browser uses to send a user-supplied Gemini key. */
export const USER_KEY_HEADER = "x-gemini-api-key";

/** Error codes the API routes return alongside a message. */
export type ApiErrorCode =
  | "rate_limited"
  | "overloaded"
  | "invalid_key"
  | "file_expired"
  /** This visitor used up their hourly allowance on the shared key. */
  | "visitor_limit"
  /** A signed-out browser's network (often a whole school) used up its shared hourly ceiling. */
  | "network_limit"
  /** Today's kits on the shared key are used up (lib/ai-budget.ts); retryAfterSeconds says when they reset. */
  | "daily_budget"
  /** The AI found nothing to study in the notes (blank, unreadable, placeholder text). Not charged. */
  | "not_study_material"
  | "other";

const MIN_WAIT = 5;
const MAX_WAIT = 90;

/** Fallback wait when Google doesn't say how long: 15s, 22s, then 30s. */
export function defaultBackoffSeconds(attempt: number) {
  return [15, 22, 30][Math.min(Math.max(attempt, 1), 3) - 1];
}

function clamp(seconds: number) {
  return Math.min(MAX_WAIT, Math.max(MIN_WAIT, Math.ceil(seconds)));
}

/**
 * Reads how long Google asked us to wait, from a Retry-After header (seconds
 * or HTTP date) or the RetryInfo / "Please retry in 17.5s" in a Gemini error body.
 */
export function parseRetryAfterSeconds(
  headers?: Record<string, string> | Headers | null,
  body?: string | null,
): number | null {
  const header =
    headers instanceof Headers
      ? headers.get("retry-after")
      : headers
        ? Object.entries(headers).find(([k]) => k.toLowerCase() === "retry-after")?.[1]
        : undefined;
  if (header) {
    const secs = Number(header);
    if (Number.isFinite(secs)) return clamp(secs);
    const date = Date.parse(header);
    if (!Number.isNaN(date)) return clamp((date - Date.now()) / 1000);
  }
  if (body) {
    const m =
      /"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/.exec(body) ??
      /retry in (\d+(?:\.\d+)?)\s*s/i.exec(body);
    if (m) return clamp(Number(m[1]));
  }
  return null;
}

/** Loose sanity check for a pasted Gemini key; Google does the real check. */
export function looksLikeApiKey(key: string) {
  return /^[A-Za-z0-9_-]{30,100}$/.test(key);
}
