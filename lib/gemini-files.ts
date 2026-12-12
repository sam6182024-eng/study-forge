/**
 * Server-only helpers for the Gemini Files API.
 *
 * Flow: the server opens a resumable upload session with the API key and hands
 * the browser only the session URL (it carries an upload_id, never the key).
 * The browser then sends the file bytes straight to Google, so large files
 * never pass through, or sit in the memory of, this server.
 */

import { looksLikeApiKey, parseRetryAfterSeconds, USER_KEY_HEADER } from "./retry";

const BASE = "https://generativelanguage.googleapis.com";

/** Google file resource names look like "files/abc123". */
export const FILE_NAME_PATTERN = /^files\/[a-z0-9-]{1,64}$/;

export class MissingApiKeyError extends Error {
  constructor() {
    super("GOOGLE_GENERATIVE_AI_API_KEY is not set");
  }
}

export class InvalidUserKeyError extends Error {
  constructor() {
    super("That doesn't look like a Gemini API key.");
  }
}

export class GeminiFilesError extends Error {
  readonly status: number;
  /** Seconds Google asked us to wait (429s), if it said. */
  readonly retryAfterSeconds: number | null;
  /** Google said the API key itself is invalid (not some other 4xx). */
  readonly keyInvalid: boolean;
  constructor(
    message: string,
    status: number,
    retryAfterSeconds: number | null = null,
    keyInvalid = false,
  ) {
    super(message);
    this.status = status;
    this.retryAfterSeconds = retryAfterSeconds;
    this.keyInvalid = keyInvalid;
  }
}

/** True only when Google's error names the API key as invalid. */
export function isInvalidKeyError(text: string) {
  return /API_KEY_INVALID|API key not valid|API key expired/i.test(text);
}

/** Temporary upstream failures worth waiting out: rate limits and 5xx. */
export function isTemporaryStatus(status: number) {
  return status === 429 || status === 500 || status === 502 || status === 503 || status === 504;
}

export type GeminiFile = {
  name: string;
  uri: string;
  mimeType: string;
  sizeBytes?: string;
  /** Base64 SHA-256 of the file bytes, computed by Google. */
  sha256Hash?: string;
  state: "STATE_UNSPECIFIED" | "PROCESSING" | "ACTIVE" | "FAILED";
};

/**
 * The key for this request: the user's own key if the browser sent one
 * (the fallback after repeated rate limits), otherwise the server's key.
 * Never log the returned value.
 */
export function resolveApiKey(request: Request): { key: string; isUserKey: boolean } {
  const userKey = request.headers.get(USER_KEY_HEADER)?.trim();
  if (userKey) {
    if (!looksLikeApiKey(userKey)) throw new InvalidUserKeyError();
    return { key: userKey, isUserKey: true };
  }
  const key = process.env.GOOGLE_GENERATIVE_AI_API_KEY;
  if (!key) throw new MissingApiKeyError();
  return { key, isUserKey: false };
}

async function failure(res: Response, action: string) {
  const text = await res.text().catch(() => "");
  let detail = "";
  try {
    detail = (JSON.parse(text) as { error?: { message?: string } }).error?.message ?? "";
  } catch {}
  return new GeminiFilesError(
    `${action} failed (${res.status})${detail ? `: ${detail}` : ""}`,
    res.status,
    res.status === 429 ? parseRetryAfterSeconds(res.headers, text) : null,
    isInvalidKeyError(text),
  );
}

/**
 * Opens a resumable upload session sized to exactly `size` bytes; Google
 * rejects an upload of any other size. `origin` must be the browser's origin,
 * or Google omits the CORS headers the browser needs to read the response.
 */
export async function startUploadSession(
  key: string,
  opts: { size: number; mimeType: string; displayName: string; origin: string },
) {
  const res = await fetch(`${BASE}/upload/v1beta/files`, {
    method: "POST",
    headers: {
      "x-goog-api-key": key,
      "X-Goog-Upload-Protocol": "resumable",
      "X-Goog-Upload-Command": "start",
      "X-Goog-Upload-Header-Content-Length": String(opts.size),
      "X-Goog-Upload-Header-Content-Type": opts.mimeType,
      "Content-Type": "application/json",
      Origin: opts.origin,
    },
    body: JSON.stringify({ file: { display_name: opts.displayName.slice(0, 512) } }),
  });
  if (!res.ok) throw await failure(res, "Starting the upload");
  const uploadUrl = res.headers.get("x-goog-upload-url");
  if (!uploadUrl) throw new GeminiFilesError("Google did not return an upload URL", 502);
  return uploadUrl;
}

/** Looks a file up in the key's project. Throws a 404/403 GeminiFilesError if it isn't there. */
export async function getFile(key: string, name: string): Promise<GeminiFile> {
  const res = await fetch(`${BASE}/v1beta/${name}`, {
    headers: { "x-goog-api-key": key },
    cache: "no-store",
  });
  if (!res.ok) throw await failure(res, `Looking up ${name}`);
  return (await res.json()) as GeminiFile;
}

/** Waits until Google has finished processing the file. */
export async function waitUntilActive(key: string, name: string, timeoutMs = 60_000) {
  const deadline = Date.now() + timeoutMs;
  let file = await getFile(key, name);
  while (file.state === "PROCESSING") {
    if (Date.now() > deadline) {
      throw new GeminiFilesError("Google is still processing the file; try again shortly", 504);
    }
    await new Promise((r) => setTimeout(r, 1500));
    file = await getFile(key, name);
  }
  if (file.state === "FAILED") {
    throw new GeminiFilesError("Google could not process this file", 422);
  }
  return file;
}

/** Best-effort delete; Google also expires uploaded files after 48 hours. */
export async function deleteFile(key: string, name: string) {
  try {
    await fetch(`${BASE}/v1beta/${name}`, {
      method: "DELETE",
      headers: { "x-goog-api-key": key },
    });
  } catch {}
}
