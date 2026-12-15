import type { DetailLevel, KitOptions, StudyKit, UploadedFileRef } from "./schema";
import { parseRetryAfterSeconds, USER_KEY_HEADER, type ApiErrorCode } from "./retry";
import { FAKE_429_HEADER, takeFake429 } from "./dev-fake-429";
import { DEVICE_HEADER, deviceId } from "./device-id";
import { KIT_STREAM_TYPE, type KitPreview, type KitStreamEvent } from "./kit-preview";

/** An error from our API routes (or Google's upload endpoint) with retry hints. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: ApiErrorCode;
  readonly retryAfterSeconds: number | null;
  constructor(message: string, status: number, code: ApiErrorCode, retryAfterSeconds: number | null) {
    super(message);
    this.status = status;
    this.code = code;
    this.retryAfterSeconds = retryAfterSeconds;
  }

  /**
   * Rate limits and upstream trouble clear up on their own; worth waiting and
   * retrying. Decided by code, not status: our own routes also return 5xx for
   * problems a retry won't fix.
   */
  get temporary() {
    return this.code === "rate_limited" || this.code === "overloaded";
  }
}

export async function errorFrom(res: Response) {
  const json = (await res.json().catch(() => null)) as {
    error?: string;
    code?: ApiErrorCode;
    retryAfterSeconds?: number | null;
  } | null;
  return new ApiError(
    json?.error ?? `Request failed (${res.status}).`,
    res.status,
    json?.code ?? (res.status === 429 ? "rate_limited" : res.status === 503 ? "overloaded" : "other"),
    json?.retryAfterSeconds ?? parseRetryAfterSeconds(res.headers),
  );
}

export function headers(userKey: string | null): HeadersInit {
  // This browser's own hourly allowance, rather than its whole network's (lib/limit-key.ts).
  const device = deviceId();
  return {
    "Content-Type": "application/json",
    ...(userKey ? { [USER_KEY_HEADER]: userKey } : {}),
    ...(device ? { [DEVICE_HEADER]: device } : {}),
  };
}

/** POSTs the file to Google's upload URL, reporting bytes sent as it goes. */
function sendBytes(uploadUrl: string, file: File, onProgress: (sent: number) => void) {
  return new Promise<{ name: string }>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", uploadUrl);
    xhr.setRequestHeader("X-Goog-Upload-Offset", "0");
    xhr.setRequestHeader("X-Goog-Upload-Command", "upload, finalize");
    xhr.responseType = "json";
    xhr.upload.onprogress = (e) => onProgress(e.loaded);
    xhr.onload = () => {
      const file = (xhr.response as { file?: { name?: string } } | null)?.file;
      if (xhr.status >= 200 && xhr.status < 300 && file?.name) {
        resolve({ name: file.name });
      } else if (xhr.status === 429 || xhr.status >= 500) {
        // Google doesn't expose Retry-After to cross-origin scripts, so read the
        // wait from the JSON error body (RetryInfo) instead.
        const body = xhr.response ? JSON.stringify(xhr.response) : null;
        reject(
          new ApiError(
            xhr.status === 429 ? "Upload rate limit reached." : "Google's upload service is busy.",
            xhr.status,
            xhr.status === 429 ? "rate_limited" : "overloaded",
            parseRetryAfterSeconds(null, body),
          ),
        );
      } else {
        reject(new ApiError(`Upload was rejected by Google (${xhr.status}).`, xhr.status, "other", null));
      }
    };
    xhr.onerror = () =>
      reject(new ApiError("Network error while uploading. Check your connection.", 0, "other", null));
    xhr.send(file);
  });
}

/**
 * Uploads files directly from the browser to the Gemini Files API.
 * Our server only opens each upload session, so the bytes never pass through it
 * and the API key never reaches the browser.
 */
export async function uploadFiles(
  files: File[],
  onProgress: (sentBytes: number, totalBytes: number) => void,
  userKey: string | null = null,
): Promise<UploadedFileRef[]> {
  const total = files.reduce((s, f) => s + f.size, 0);
  const sent = files.map(() => 0);
  const report = () => onProgress(sent.reduce((a, b) => a + b, 0), total);
  report();

  const results = await Promise.allSettled(
    files.map(async (file, i) => {
      const res = await fetch("/api/uploads", {
        method: "POST",
        headers: headers(userKey),
        body: JSON.stringify({ name: file.name, mimeType: file.type, size: file.size }),
      });
      if (!res.ok) throw await errorFrom(res);
      const { uploadUrl } = (await res.json()) as { uploadUrl: string };

      const { name } = await sendBytes(uploadUrl, file, (bytes) => {
        sent[i] = bytes;
        report();
      });
      sent[i] = file.size;
      report();
      return { name: file.name, fileName: name, mimeType: file.type };
    }),
  );

  const failed = results.find((r) => r.status === "rejected");
  const refs = results.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
  if (failed) {
    // Don't leave the files that did upload sitting with Google.
    if (refs.length) void discardUploads(refs, userKey);
    throw failed.reason;
  }
  return refs;
}

/**
 * Asks the server to delete uploads the browser is giving up on. Must use the
 * key they were uploaded with. `keepalive` lets it finish while the tab closes.
 */
export async function discardUploads(
  refs: UploadedFileRef[],
  userKey: string | null,
  options: { keepalive?: boolean } = {},
) {
  try {
    await fetch("/api/uploads/discard", {
      method: "POST",
      headers: headers(userKey),
      body: JSON.stringify({ fileNames: refs.map((r) => r.fileName) }),
      keepalive: options.keepalive,
    });
  } catch {
    // Best effort: Google deletes uploaded files after 48 hours anyway.
  }
}

/** `unchecked`: the answer checker couldn't run, so the student is told the answers weren't double-checked. */
export type GeneratedKit = { kit: StudyKit; cached: boolean; unchecked: boolean };

/** Receives the kit as it's written; null means start over (the server switched provider). */
export type PreviewHandler = (preview: KitPreview | null) => void;

/** The connection dropped mid-kit. Temporary: a retry is cheap (a finished kit is cached). */
const connectionLost = () =>
  new ApiError("The connection dropped before your kit was finished.", 0, "overloaded", 5);

/** Reads the streamed response: previews, then the kit or an error. */
async function readKitStream(body: ReadableStream<Uint8Array>, onPreview?: PreviewHandler): Promise<GeneratedKit> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    for (;;) {
      const { value, done } = await reader.read();
      buffer += decoder.decode(value, { stream: !done });
      const lines = buffer.split("\n");
      buffer = done ? "" : (lines.pop() ?? "");
      for (const line of lines) {
        if (!line.trim()) continue;
        const event = JSON.parse(line) as KitStreamEvent;
        if (event.type === "preview") onPreview?.(event.preview);
        else if (event.type === "reset") onPreview?.(null);
        else if (event.type === "kit")
          return { kit: event.kit as StudyKit, cached: event.cached === true, unchecked: event.unchecked === true };
        else if (event.type === "error") {
          throw new ApiError(
            event.error,
            event.status,
            (event.code as ApiErrorCode | undefined) ?? "other",
            event.retryAfterSeconds ?? null,
          );
        }
      }
      if (done) throw connectionLost();
    }
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw connectionLost(); // network error, or a line cut off mid-way
  } finally {
    reader.cancel().catch(() => {});
  }
}

async function postGenerate(payload: object, userKey: string | null, onPreview?: PreviewHandler): Promise<GeneratedKit> {
  // Dev-only fake 429 (see lib/dev-fake-429.ts).
  const fakeWait = takeFake429();
  const res = await fetch("/api/generate-study-kit", {
    method: "POST",
    headers: {
      ...headers(userKey),
      ...(fakeWait != null ? { [FAKE_429_HEADER]: String(fakeWait) } : {}),
    },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw await errorFrom(res);
  if (res.body && res.headers.get("content-type")?.includes(KIT_STREAM_TYPE)) {
    return readKitStream(res.body, onPreview);
  }
  // Cache hits, and kits that finished before streaming started, come back whole.
  const json = (await res.json().catch(() => null)) as { kit?: StudyKit; cached?: boolean; unchecked?: boolean } | null;
  if (!json?.kit) throw new ApiError("Your kit didn't arrive. Please try again.", 502, "other", null);
  return { kit: json.kit, cached: json.cached === true, unchecked: json.unchecked === true };
}

/** How the kit should be made: detail level, plus any style and focus. */
export type KitSettings = KitOptions & { detailLevel: DetailLevel };

/** Asks the server to build a study kit from already-uploaded files with `pages` pages in all. */
export function generateKit(
  refs: UploadedFileRef[],
  pages: number,
  settings: KitSettings,
  userKey: string | null = null,
  onPreview?: PreviewHandler,
) {
  return postGenerate({ source: "files", files: refs, pages, ...settings }, userKey, onPreview);
}

/** Asks the server to build a study kit from pasted or extracted text. */
export function generateKitFromText(
  text: string,
  sourceNames: string[],
  settings: KitSettings,
  userKey: string | null = null,
  onPreview?: PreviewHandler,
) {
  return postGenerate({ source: "text", text, sourceNames, ...settings }, userKey, onPreview);
}
