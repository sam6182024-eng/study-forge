/**
 * Server-only helpers for the Gemini Files API.
 *
 * Flow: the server opens a resumable upload session with the API key and hands
 * the browser only the session URL (it carries an upload_id, never the key).
 * The browser then sends the file bytes straight to Google, so large files
 * never pass through, or sit in the memory of, this server.
 */

const BASE = "https://generativelanguage.googleapis.com";

/** Google file resource names look like "files/abc123". */
export const FILE_NAME_PATTERN = /^files\/[a-z0-9-]{1,64}$/;

export class MissingApiKeyError extends Error {
  constructor() {
    super("GOOGLE_GENERATIVE_AI_API_KEY is not set");
  }
}

export class GeminiFilesError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export type GeminiFile = {
  name: string;
  uri: string;
  mimeType: string;
  sizeBytes?: string;
  state: "STATE_UNSPECIFIED" | "PROCESSING" | "ACTIVE" | "FAILED";
};

function apiKey() {
  const key = process.env.GOOGLE_GENERATIVE_AI_API_KEY;
  if (!key) throw new MissingApiKeyError();
  return key;
}

async function failure(res: Response, action: string) {
  let detail = "";
  try {
    const body = (await res.json()) as { error?: { message?: string } };
    detail = body.error?.message ?? "";
  } catch {}
  return new GeminiFilesError(`${action} failed (${res.status})${detail ? `: ${detail}` : ""}`, res.status);
}

/**
 * Opens a resumable upload session sized to exactly `size` bytes; Google
 * rejects an upload of any other size. `origin` must be the browser's origin,
 * or Google omits the CORS headers the browser needs to read the response.
 */
export async function startUploadSession(opts: {
  size: number;
  mimeType: string;
  displayName: string;
  origin: string;
}) {
  const res = await fetch(`${BASE}/upload/v1beta/files`, {
    method: "POST",
    headers: {
      "x-goog-api-key": apiKey(),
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

/** Looks a file up in this project. Throws a 404 GeminiFilesError if it isn't ours. */
export async function getFile(name: string): Promise<GeminiFile> {
  const res = await fetch(`${BASE}/v1beta/${name}`, {
    headers: { "x-goog-api-key": apiKey() },
    cache: "no-store",
  });
  if (!res.ok) throw await failure(res, `Looking up ${name}`);
  return (await res.json()) as GeminiFile;
}

/** Waits until Google has finished processing the file. */
export async function waitUntilActive(name: string, timeoutMs = 60_000) {
  const deadline = Date.now() + timeoutMs;
  let file = await getFile(name);
  while (file.state === "PROCESSING") {
    if (Date.now() > deadline) {
      throw new GeminiFilesError("Google is still processing the file; try again shortly", 504);
    }
    await new Promise((r) => setTimeout(r, 1500));
    file = await getFile(name);
  }
  if (file.state === "FAILED") {
    throw new GeminiFilesError("Google could not process this file", 422);
  }
  return file;
}

/** Best-effort delete; Google also expires uploaded files after 48 hours. */
export async function deleteFile(name: string) {
  try {
    await fetch(`${BASE}/v1beta/${name}`, {
      method: "DELETE",
      headers: { "x-goog-api-key": apiKey() },
    });
  } catch {}
}
