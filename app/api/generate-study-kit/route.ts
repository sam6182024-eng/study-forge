import {
  APICallError,
  LoadAPIKeyError,
  NoObjectGeneratedError,
  NoOutputGeneratedError,
  type FilePart,
  type ModelMessage,
} from "ai";
import { z } from "zod";
import {
  ACCEPTED_MIME_TYPES,
  DETAIL_LEVELS,
  MAX_FILE_BYTES,
  MAX_FILES,
  MAX_TEXT_CHARS,
  MAX_TOTAL_BYTES,
  type StudyKit,
} from "@/lib/schema";
import {
  deleteFile,
  FILE_NAME_PATTERN,
  GeminiFilesError,
  InvalidUserKeyError,
  isInvalidKeyError,
  isTemporaryStatus,
  MissingApiKeyError,
  resolveApiKey,
  waitUntilActive,
  type GeminiFile,
} from "@/lib/gemini-files";
import { looksLikeApiKey, parseRetryAfterSeconds, USER_KEY_HEADER, type ApiErrorCode } from "@/lib/retry";
import { FAKE_429_HEADER } from "@/lib/dev-fake-429";
import { describeWait, kitCount, takeKit, visitorId } from "@/lib/visitor-limit";
import { filesCacheKey, getCachedKit, setCachedKit, textCacheKey } from "@/lib/kit-cache";
import { instructionsFor, textPrompt } from "@/lib/ai/prompt";
import {
  generateKitWith,
  geminiProviders,
  textProviders,
  UnusableKitError,
} from "@/lib/ai/generate";

// Large documents can take a while for the model to read, and the text chain
// may try up to three providers.
export const maxDuration = 300;

const detailLevel = z.enum(DETAIL_LEVELS).default("standard");

const filesRequest = z.object({
  source: z.literal("files"),
  detailLevel,
  files: z
    .array(
      z.object({
        name: z.string().max(300),
        fileName: z.string().regex(FILE_NAME_PATTERN, "Invalid file reference."),
        mimeType: z.enum(ACCEPTED_MIME_TYPES),
      }),
    )
    .min(1, "Upload at least one file.")
    .max(MAX_FILES, `Upload at most ${MAX_FILES} files.`),
});

const textRequest = z.object({
  source: z.literal("text"),
  detailLevel,
  text: z
    .string()
    .trim()
    .min(80, "Add a bit more text (at least a few sentences) to build a kit from.")
    .max(MAX_TEXT_CHARS, `Text is too long (max ${MAX_TEXT_CHARS.toLocaleString("en-US")} characters).`),
  sourceNames: z.array(z.string().max(300)).max(MAX_FILES).default([]),
});

const requestSchema = z.discriminatedUnion("source", [filesRequest, textRequest]);

type ErrorBody = { error: string; code: ApiErrorCode; retryAfterSeconds: number | null };

function jsonError(
  message: string,
  status: number,
  code: ApiErrorCode = "other",
  retryAfterSeconds: number | null = null,
) {
  const body: ErrorBody = { error: message, code, retryAfterSeconds };
  return Response.json(body, {
    status,
    headers: retryAfterSeconds ? { "Retry-After": String(retryAfterSeconds) } : undefined,
  });
}

function kitResponse(kit: StudyKit, cached: boolean) {
  return Response.json({ kit, cached });
}

const BUSY_MESSAGE =
  "The free AI services are busy right now. StudyForge will retry automatically in a moment.";

/** The visitor's own Gemini key, if the browser sent one (validated loosely). */
function userKeyFrom(request: Request) {
  const key = request.headers.get(USER_KEY_HEADER)?.trim();
  if (!key) return null;
  if (!looksLikeApiKey(key)) throw new InvalidUserKeyError();
  return key;
}

/**
 * Charges one kit against the visitor's hourly allowance on the shared keys.
 * Returns an error response when it's used up, else a refund for failures.
 */
async function charge(request: Request) {
  const allowance = await takeKit(visitorId(request));
  if (!allowance.ok) {
    return {
      denied: jsonError(
        `You've made ${kitCount(allowance.limit)} this hour on the free tier. Try again in ${describeWait(allowance.retryAfterSeconds)}, or use your own Gemini key.`,
        429,
        "visitor_limit",
        allowance.retryAfterSeconds,
      ),
    };
  }
  return { refund: allowance.refund };
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError("Request body must be valid JSON.", 400);
  }
  // Pages opened before text kits existed send files without a source.
  if (body && typeof body === "object" && !("source" in body) && "files" in body) {
    body = { ...body, source: "files" };
  }

  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const message = issue?.path.includes("mimeType")
      ? "Only PDF, PNG, JPG/JPEG and WEBP files are supported."
      : (issue?.message ?? "Invalid request.");
    return jsonError(message, 400);
  }

  // Dev-only fake 429 (see lib/dev-fake-429.ts): answer before touching any
  // AI provider or the files, so a retry can reuse the uploads.
  const fakeWait = request.headers.get(FAKE_429_HEADER);
  if (process.env.NODE_ENV === "development" && fakeWait) {
    return jsonError(
      `${BUSY_MESSAGE} (fake, dev only)`,
      429,
      "rate_limited",
      Math.max(1, Math.min(90, Number(fakeWait) || 8)),
    );
  }

  return parsed.data.source === "text"
    ? generateFromText(request, parsed.data)
    : generateFromFiles(request, parsed.data);
}

/* ---------------- text: pasted notes or text extracted from PDFs ---------------- */

async function generateFromText(request: Request, input: z.infer<typeof textRequest>) {
  let refund: (() => Promise<void>) | undefined;
  let succeeded = false;
  try {
    const userKey = userKeyFrom(request);

    // Same notes at the same detail level: answer from the cache at zero cost
    // (and without counting against the hourly allowance).
    const hash = textCacheKey(input.text, input.detailLevel);
    const cached = await getCachedKit(hash);
    if (cached) return kitResponse(cached, true);

    const providers = textProviders(userKey);
    if (providers.length === 0) throw new MissingApiKeyError();

    if (!userKey) {
      const result = await charge(request);
      if (result.denied) return result.denied;
      refund = result.refund;
    }

    const { kit, provider, model } = await generateKitWith(providers, {
      instructions: instructionsFor(input.detailLevel),
      messages: [{ role: "user", content: textPrompt(input.text, input.sourceNames) }],
      detailLevel: input.detailLevel,
    });
    console.info(`[generate-study-kit] text kit from ${provider} (${model})`);

    succeeded = true;
    await setCachedKit(hash, kit);
    return kitResponse(kit, false);
  } catch (error) {
    return errorResponse(error);
  } finally {
    // Only kits actually delivered count against the visitor's allowance.
    if (!succeeded) await refund?.();
  }
}

/* ---------------- files: images and scanned PDFs, read by Gemini ---------------- */

async function generateFromFiles(request: Request, input: z.infer<typeof filesRequest>) {
  const refs = input.files;
  const fileNames = [...new Set(refs.map((f) => f.fileName))];
  let key: string | null = null;
  // On a temporary failure the files stay with Google so a retry can reuse them.
  let keepFiles = false;
  let refund: (() => Promise<void>) | undefined;
  let succeeded = false;

  try {
    const resolved = resolveApiKey(request);
    key = resolved.key;
    const activeKey = key;

    // Look every file up with the key: this proves it was uploaded to that
    // project, and gives us its real type, size and hash rather than trusting the client.
    let uploaded: GeminiFile[];
    try {
      uploaded = await Promise.all(refs.map((f) => waitUntilActive(activeKey, f.fileName)));
    } catch (error) {
      if (error instanceof GeminiFilesError && (error.status === 404 || error.status === 403)) {
        return jsonError(
          "An uploaded file has expired or wasn't found. Please upload it again.",
          400,
          "file_expired",
        );
      }
      throw error;
    }

    let total = 0;
    for (const file of uploaded) {
      const size = Number(file.sizeBytes ?? 0);
      total += size;
      if (!(ACCEPTED_MIME_TYPES as readonly string[]).includes(file.mimeType)) {
        return jsonError("Only PDF, PNG, JPG/JPEG and WEBP files are supported.", 400);
      }
      if (size > MAX_FILE_BYTES) {
        return jsonError(`Files must be under ${MAX_FILE_BYTES / 1024 / 1024} MB.`, 413);
      }
    }
    if (total > MAX_TOTAL_BYTES) {
      return jsonError(
        `Files are too large together (max ${MAX_TOTAL_BYTES / 1024 / 1024} MB).`,
        413,
      );
    }

    const hash = filesCacheKey(
      uploaded.map((f) => f.sha256Hash),
      input.detailLevel,
    );
    const cached = hash ? await getCachedKit(hash) : null;
    if (cached) return kitResponse(cached, true);

    // Per-visitor allowance on the shared key (own keys spend their own quota).
    if (!resolved.isUserKey) {
      const result = await charge(request);
      if (result.denied) return result.denied;
      refund = result.refund;
    }

    // Files API URLs are passed to Gemini by reference; the SDK doesn't download them.
    const fileParts: FilePart[] = uploaded.map((file, i) => ({
      type: "file",
      data: new URL(file.uri),
      mediaType: file.mimeType,
      filename: refs[i].name,
    }));
    const messages: ModelMessage[] = [
      {
        role: "user",
        content: [
          {
            type: "text",
            text: `Create a study kit from these ${fileParts.length} file(s): ${refs
              .map((f) => f.name)
              .join(", ")}.`,
          },
          ...fileParts,
        ],
      },
    ];

    const { kit } = await generateKitWith(geminiProviders(activeKey), {
      instructions: instructionsFor(input.detailLevel),
      messages,
      detailLevel: input.detailLevel,
    });

    succeeded = true;
    if (hash) await setCachedKit(hash, kit);
    return kitResponse(kit, false);
  } catch (error) {
    if (
      (APICallError.isInstance(error) && isTemporaryStatus(error.statusCode ?? 502)) ||
      (error instanceof GeminiFilesError && isTemporaryStatus(error.status))
    ) {
      keepFiles = true;
    }
    return errorResponse(error);
  } finally {
    if (!succeeded) await refund?.();
    // The kit is saved in the browser, so Google's copies aren't needed any more.
    if (key && !keepFiles) {
      const k = key;
      await Promise.all(fileNames.map((name) => deleteFile(k, name)));
    }
  }
}

/* ---------------- errors ---------------- */

/** Maps a failure to a response; rate limits and outages are retried by the browser. */
function errorResponse(error: unknown) {
  if (!(APICallError.isInstance(error) || error instanceof GeminiFilesError)) {
    console.error("[generate-study-kit]", error instanceof Error ? error.message : error);
  }

  if (LoadAPIKeyError.isInstance(error) || error instanceof MissingApiKeyError) {
    return jsonError(
      "Server has no AI key configured. Add GROQ_API_KEY, MISTRAL_API_KEY, OPENROUTER_API_KEY or GOOGLE_GENERATIVE_AI_API_KEY to .env.local and restart.",
      500,
    );
  }
  if (error instanceof InvalidUserKeyError) {
    return jsonError(error.message, 401, "invalid_key");
  }
  if (
    NoObjectGeneratedError.isInstance(error) ||
    NoOutputGeneratedError.isInstance(error) ||
    error instanceof UnusableKitError
  ) {
    return jsonError(
      "The AI couldn't produce a valid study kit from this material. Try again, or try clearer or shorter notes.",
      502,
    );
  }
  if (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")) {
    return jsonError(BUSY_MESSAGE, 503, "overloaded");
  }
  if (APICallError.isInstance(error)) {
    const status = error.statusCode ?? 502;
    if (isTemporaryStatus(status) || status === 413) {
      return status === 429 || status === 413
        ? jsonError(
            BUSY_MESSAGE,
            429,
            "rate_limited",
            parseRetryAfterSeconds(error.responseHeaders, error.responseBody),
          )
        : jsonError(BUSY_MESSAGE, 503, "overloaded");
    }
    // Only when Google names the key: other 403s (model or project access) are not key problems.
    if (isInvalidKeyError(`${error.message} ${error.responseBody ?? ""}`)) {
      return jsonError("That Gemini API key was rejected by Google.", 401, "invalid_key");
    }
    if (status === 400 && /schema/i.test(error.message)) {
      // Our output schema was rejected, not the user's material: a server-side bug.
      return jsonError("The AI rejected the study kit format. This is a bug in StudyForge.", 500);
    }
    if (status === 400) {
      return jsonError(
        "The AI provider rejected this material. Make sure files are valid, readable PDFs or images.",
        400,
      );
    }
    return jsonError(`AI provider error: ${error.message}`, 502);
  }
  if (error instanceof GeminiFilesError) {
    if (isTemporaryStatus(error.status)) {
      return error.status === 429
        ? jsonError(BUSY_MESSAGE, 429, "rate_limited", error.retryAfterSeconds)
        : jsonError(BUSY_MESSAGE, 503, "overloaded");
    }
    if (error.keyInvalid) {
      return jsonError("That Gemini API key was rejected by Google.", 401, "invalid_key");
    }
    return jsonError(error.message, 502);
  }
  return jsonError("Something went wrong while generating your study kit.", 500);
}

