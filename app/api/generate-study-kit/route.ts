import { rejectBots } from "@/lib/bot-check";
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
  DETAIL_LEVELS,
  MAX_FILE_BYTES,
  MAX_FILES,
  MAX_TEXT_CHARS,
  MAX_TEXT_FILE_BYTES,
  MAX_TOTAL_BYTES,
  type DetailLevel,
  type KitOptions,
  type KitStyle,
  cleanFocus,
  cleanStyles,
  KIT_STYLES,
  MAX_FOCUS_CHARS,
  MAX_PAGES,
  type StudyKit,
  UPLOAD_MIME_TYPES,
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
import { describeWait, kitCount, takeKit } from "@/lib/visitor-limit";
import { BUDGET_MESSAGE, isDailyQuotaError, secondsUntilReset, takeBudget } from "@/lib/ai-budget";
import { limitKey } from "@/lib/limit-key";
import { countEvent, countModel } from "@/lib/stats";
import { filesCacheKey, getCachedKit, setCachedKit, textCacheKey } from "@/lib/kit-cache";
import { filesPrompt, instructionsFor, textPrompt } from "@/lib/ai/prompt";
import { checkKit, type CheckResult } from "@/lib/ai/verify";
import {
  checkerModels,
  ClientGoneError,
  generateKitWith,
  geminiProviders,
  NotStudyMaterialError,
  ProvidersBusyError,
  StallError,
  textProviders,
  UnusableKitError,
  type GenerateHooks,
} from "@/lib/ai/generate";
import { KIT_STREAM_TYPE, previewFromPartial, type KitStreamEvent } from "@/lib/kit-preview";

// Large documents can take a while for the model to read, and the text chain
// may try several providers. Kits stream to the browser as they're written.
export const maxDuration = 300;

const detailLevel = z.enum(DETAIL_LEVELS).default("standard");
const styles = z.array(z.enum(KIT_STYLES)).max(KIT_STYLES.length).default([]).transform(cleanStyles);
const focus = z
  .string()
  .trim()
  .max(MAX_FOCUS_CHARS, `Keep "Focus on" to ${MAX_FOCUS_CHARS} characters.`)
  .default("")
  .transform(cleanFocus);

const filesRequest = z.object({
  source: z.literal("files"),
  detailLevel,
  styles,
  focus,
  files: z
    .array(
      z.object({
        name: z.string().max(300),
        fileName: z.string().regex(FILE_NAME_PATTERN, "Invalid file reference."),
        mimeType: z.enum(UPLOAD_MIME_TYPES),
      }),
    )
    .min(1, "Upload at least one file.")
    .max(MAX_FILES, `Upload at most ${MAX_FILES} files.`),
  /** Pages chosen in all; it only sets how many cards and questions to ask for. Older pages don't send it. */
  pages: z.number().int().min(1).max(MAX_PAGES).optional(),
});

const textRequest = z.object({
  source: z.literal("text"),
  detailLevel,
  styles,
  focus,
  text: z
    .string()
    .trim()
    .min(80, "Add a bit more text (at least a few sentences) to build a kit from.")
    .max(MAX_TEXT_CHARS, `Text is too long (max ${MAX_TEXT_CHARS.toLocaleString("en-US")} characters).`),
  sourceNames: z.array(z.string().max(300)).max(MAX_FILES).default([]),
});

const requestSchema = z.discriminatedUnion("source", [filesRequest, textRequest]);

/** The kit's style and focus, from a validated request. */
function optionsOf(input: { styles: KitStyle[]; focus: string }): KitOptions {
  return { styles: input.styles, focus: input.focus };
}

type ErrorBody = { error: string; code: ApiErrorCode; retryAfterSeconds: number | null };

function jsonError(
  message: string,
  status: number,
  code: ApiErrorCode = "other",
  retryAfterSeconds: number | null = null,
) {
  const body: ErrorBody = { error: message, code, retryAfterSeconds };
  if (status >= 500 || code === "rate_limited") void countEvent("kit_failures");
  return Response.json(body, {
    status,
    headers: retryAfterSeconds ? { "Retry-After": String(retryAfterSeconds) } : undefined,
  });
}

/** `unchecked`: no model could double-check the answers, so the student is told (see lib/ai/verify.ts). */
function kitResponse(kit: StudyKit, cached: boolean, unchecked = false) {
  void countEvent("kits");
  return Response.json(unchecked ? { kit, cached, unchecked } : { kit, cached });
}

/** Counts how a kit's answer check went, for the admin overview. */
function countCheck(result: CheckResult) {
  void countEvent(result.checkedBy === "other" ? "checks_other" : result.checkedBy === "same" ? "checks_self" : "checks_failed");
  if (result.attempts) void countEvent("check_calls", result.attempts);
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
  const allowance = await takeKit(await limitKey(request));
  if (!allowance.ok) {
    void countEvent("limit_hits");
    const wait = describeWait(allowance.retryAfterSeconds);
    return {
      denied: jsonError(
        allowance.network
          ? `Students on your network (often a whole school's Wi-Fi) have made ${kitCount(allowance.limit)} this hour, the most StudyForge allows from one network. Sign in to get your own limit, or try again in ${wait}.`
          : `You've made ${kitCount(allowance.limit)} this hour, the most StudyForge allows. Try again in ${wait}, or use your own Gemini key.`,
        429,
        allowance.network ? "network_limit" : "visitor_limit",
        allowance.retryAfterSeconds,
      ),
    };
  }
  // Then today's budget for everyone (see lib/ai-budget.ts).
  const budget = await takeBudget();
  if (!budget.ok) {
    await allowance.refund?.();
    void countEvent("budget_hits");
    return { denied: jsonError(BUDGET_MESSAGE, 429, "daily_budget", budget.retryAfterSeconds) };
  }
  return {
    refund: async () => {
      await allowance.refund?.();
      await budget.refund();
    },
  };
}

export async function POST(request: Request) {
  // Before anything else: scripted requests never reach the cache, the limit or the AI.
  const bot = await rejectBots();
  if (bot) return bot;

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
      ? "StudyForge can read PDFs, Word and PowerPoint files, and photos (PNG, JPG or WEBP). Save other files as a PDF first."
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
  let hash: string;
  let providers: ReturnType<typeof textProviders>;
  let userKey: string | null = null;
  // A kit whose answers couldn't be double-checked is delivered, but not cached for others.
  let checked = true;
  try {
    userKey = userKeyFrom(request);

    // Same notes at the same detail level: answer from the cache at zero cost
    // (and without counting against the hourly allowance).
    hash = textCacheKey(input.text, input.detailLevel, optionsOf(input));
    const cached = await getCachedKit(hash);
    if (cached) return kitResponse(cached, true);

    providers = textProviders(userKey);
    if (providers.length === 0) throw new MissingApiKeyError();

    if (!userKey) {
      const result = await charge(request);
      if (result.denied) return result.denied;
      refund = result.refund;
    }
  } catch (error) {
    await refund?.();
    return errorResponse(error);
  }

  return streamedKit(
    request,
    input.detailLevel,
    async (hooks) => {
      const { kit, provider, model } = await generateKitWith(
        providers,
        {
          instructions: instructionsFor(input.detailLevel, optionsOf(input)),
          messages: [
            { role: "user", content: textPrompt(input.text, input.sourceNames, input.focus, input.detailLevel) },
          ],
          detailLevel: input.detailLevel,
          options: optionsOf(input),
        },
        hooks,
      );
      console.info(`[generate-study-kit] text kit from ${provider} (${model})`);
      void countModel(model, { made: true });
      // A second Gemini model double-checks every answer (see lib/ai/verify.ts).
      const checkKey = userKey ?? process.env.GOOGLE_GENERATIVE_AI_API_KEY;
      if (!checkKey) {
        checked = false;
        return { kit, unchecked: true };
      }
      hooks.onChecking?.(kit);
      const result = await checkKit(kit, {
        models: checkerModels(checkKey, model),
        source: [{ type: "text", text: input.text }],
        signal: request.signal,
        writtenBy: model,
      });
      countCheck(result);
      checked = result.checked;
      return { kit: result.kit, unchecked: !result.checked };
    },
    async (outcome) => {
      // Only kits actually delivered count against the visitor's allowance; only checked ones are cached.
      if (!outcome.ok) await refund?.();
      else if (checked) await setCachedKit(hash, outcome.kit);
    },
  );
}

/* ---------------- files: images and scanned PDFs, read by Gemini ---------------- */

async function generateFromFiles(request: Request, input: z.infer<typeof filesRequest>) {
  const refs = input.files;
  const fileNames = [...new Set(refs.map((f) => f.fileName))];
  let key: string | null = null;
  let refund: (() => Promise<void>) | undefined;
  /**
   * The kit is saved in the browser, so Google's copies aren't needed any
   * more. After a temporary failure they stay so a retry can reuse them.
   */
  const removeFiles = async (error?: unknown) => {
    if (!key || (error !== undefined && isTemporaryFailure(error))) return;
    const k = key;
    await Promise.all(fileNames.map((name) => deleteFile(k, name)));
  };
  /** A response before generation starts: the files aren't needed any more. */
  const early = async (response: Response) => {
    await removeFiles();
    return response;
  };
  let activeKey: string;
  let hash: string | null;
  let messages: ModelMessage[];
  let fileParts: FilePart[];
  // A kit whose answers couldn't be double-checked is delivered, but not cached for others.
  let checked = true;

  try {
    const resolved = resolveApiKey(request);
    key = resolved.key;
    activeKey = resolved.key;
    const lookupKey = resolved.key;

    // Look every file up with the key: this proves it was uploaded to that
    // project, and gives us its real type, size and hash rather than trusting the client.
    let uploaded: GeminiFile[];
    try {
      uploaded = await Promise.all(refs.map((f) => waitUntilActive(lookupKey, f.fileName)));
    } catch (error) {
      if (error instanceof GeminiFilesError && (error.status === 404 || error.status === 403)) {
        return early(
          jsonError("One of your files is no longer available. Add it again, then press Create.", 400, "file_expired"),
        );
      }
      throw error;
    }

    let total = 0;
    let textBytes = 0;
    for (const file of uploaded) {
      const size = Number(file.sizeBytes ?? 0);
      total += size;
      if (file.mimeType === "text/plain") textBytes += size;
      if (!(UPLOAD_MIME_TYPES as readonly string[]).includes(file.mimeType)) {
        return early(jsonError("StudyForge can read PDFs, Word and PowerPoint files, and photos (PNG, JPG or WEBP). Save other files as a PDF first.", 400));
      }
      if (size > MAX_FILE_BYTES) {
        return early(jsonError(`Each file must be under ${MAX_FILE_BYTES / 1024 / 1024} MB.`, 413));
      }
    }
    // Text costs far more to read per megabyte than a PDF or photo, so it keeps the text limit.
    if (textBytes > MAX_TEXT_FILE_BYTES) {
      return early(jsonError("There's too much text for one kit. Choose fewer slides or a shorter document.", 413));
    }
    if (total > MAX_TOTAL_BYTES) {
      return early(jsonError(`These files are too big together. The most is ${MAX_TOTAL_BYTES / 1024 / 1024} MB in total.`, 413));
    }

    hash = filesCacheKey(
      uploaded.map((f) => f.sha256Hash),
      input.detailLevel,
      optionsOf(input),
    );
    const cached = hash ? await getCachedKit(hash) : null;
    if (cached) return early(kitResponse(cached, true));

    // Per-visitor allowance on the shared key (own keys spend their own quota).
    if (!resolved.isUserKey) {
      const result = await charge(request);
      if (result.denied) return early(result.denied);
      refund = result.refund;
    }

    // Files API URLs are passed to Gemini by reference; the SDK doesn't download them.
    fileParts = uploaded.map((file, i) => ({
      type: "file",
      data: new URL(file.uri),
      mediaType: file.mimeType,
      filename: refs[i].name,
    }));
    messages = [
      {
        role: "user",
        content: [
          {
            type: "text",
            text: filesPrompt(
              refs.map((f) => f.name),
              input.pages ?? refs.length,
              input.detailLevel,
              input.focus,
            ),
          },
          ...fileParts,
        ],
      },
    ];
  } catch (error) {
    await refund?.();
    await removeFiles(error);
    return errorResponse(error);
  }

  return streamedKit(
    request,
    input.detailLevel,
    async (hooks) => {
      const { kit, model } = await generateKitWith(
        geminiProviders(activeKey),
        {
          instructions: instructionsFor(input.detailLevel, optionsOf(input)),
          messages,
          detailLevel: input.detailLevel,
          options: optionsOf(input),
        },
        hooks,
      );
      console.info(`[generate-study-kit] file kit from gemini (${model})`);
      void countModel(model, { made: true });
      // A second Gemini model double-checks every answer against the same files, which are
      // still with Google until `finish` below removes them.
      hooks.onChecking?.(kit);
      const result = await checkKit(kit, {
        models: checkerModels(activeKey, model),
        source: fileParts,
        signal: request.signal,
        writtenBy: model,
      });
      countCheck(result);
      checked = result.checked;
      return { kit: result.kit, unchecked: !result.checked };
    },
    async (outcome) => {
      if (outcome.ok) {
        if (hash && checked) await setCachedKit(hash, outcome.kit);
        await removeFiles();
      } else {
        await refund?.();
        await removeFiles(outcome.error);
      }
    },
  );
}

/** Rate limits, outages and stalls clear up: a retry can reuse the uploaded files. */
function isTemporaryFailure(error: unknown) {
  return (
    // A used-up daily quota isn't temporary enough: the files would wait for hours.
    !isDailyQuotaError(error) &&
    (APICallError.isInstance(error) && isTemporaryStatus(error.statusCode ?? 502)) ||
    (error instanceof GeminiFilesError && isTemporaryStatus(error.status)) ||
    error instanceof StallError ||
    error instanceof ProvidersBusyError ||
    (error instanceof Error && error.name === "TimeoutError")
  );
}

/* ---------------- errors ---------------- */

/** Maps a failure to a response; rate limits and outages are retried by the browser. */
function errorResponse(error: unknown) {
  if (
    !(
      APICallError.isInstance(error) ||
      error instanceof GeminiFilesError ||
      error instanceof StallError ||
      error instanceof ProvidersBusyError ||
      error instanceof ClientGoneError ||
      error instanceof NotStudyMaterialError
    )
  ) {
    console.error("[generate-study-kit]", error instanceof Error ? error.message : error);
  }

  if (LoadAPIKeyError.isInstance(error) || error instanceof MissingApiKeyError) {
    return jsonError(
      "Server has no AI key configured. Add GROQ_API_KEY, MISTRAL_API_KEY, OPENROUTER_API_KEY or GOOGLE_GENERATIVE_AI_API_KEY to .env.local and restart.",
      500,
    );
  }
  if (error instanceof ProvidersBusyError) {
    return jsonError(BUSY_MESSAGE, 429, "rate_limited", 30);
  }
  // Google's daily quota is used up: retrying won't help until it resets, so say when.
  if (isDailyQuotaError(error)) {
    return jsonError(BUDGET_MESSAGE, 429, "daily_budget", secondsUntilReset());
  }
  if (error instanceof StallError || error instanceof ClientGoneError) {
    return jsonError(BUSY_MESSAGE, 503, "overloaded");
  }
  if (error instanceof InvalidUserKeyError) {
    return jsonError(error.message, 401, "invalid_key");
  }
  if (error instanceof NotStudyMaterialError) {
    return jsonError(error.message, 422, "not_study_material");
  }
  if (
    NoObjectGeneratedError.isInstance(error) ||
    NoOutputGeneratedError.isInstance(error) ||
    error instanceof UnusableKitError
  ) {
    return jsonError(
      "The AI couldn't make a complete kit from this material. Try again, or use clearer or shorter notes.",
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
      return jsonError("Google didn't accept that Gemini API key. Check you copied all of it.", 401, "invalid_key");
    }
    if (status === 400 && /schema/i.test(error.message)) {
      // Our output schema was rejected, not the user's material: a server-side bug.
      return jsonError("Something went wrong on our side while making your kit. Your notes are still here: try again in a moment.", 500);
    }
    if (status === 400) {
      return jsonError(
        "The AI couldn't read this material. Check that your files open normally as PDFs or photos, then try again.",
        400,
      );
    }
    // Students get a plain message; Google's own wording goes to the server log for debugging.
    console.error("[generate-study-kit] AI call failed:", status, error.message);
    return jsonError("The AI service ran into a problem. Your notes are still here: try again in a moment.", 502);
  }
  if (error instanceof GeminiFilesError) {
    if (isTemporaryStatus(error.status)) {
      return error.status === 429
        ? jsonError(BUSY_MESSAGE, 429, "rate_limited", error.retryAfterSeconds)
        : jsonError(BUSY_MESSAGE, 503, "overloaded");
    }
    if (error.keyInvalid) {
      return jsonError("Google didn't accept that Gemini API key. Check you copied all of it.", 401, "invalid_key");
    }
    console.error("[generate-study-kit] Gemini files:", error.status, error.message);
    return jsonError("Google couldn't read one of your files. Check it opens normally, then try again.", 502);
  }
  return jsonError("Something went wrong while making your study kit. Try again in a moment.", 500);
}


/* ---------------- streaming ---------------- */

type Outcome = { ok: true; kit: StudyKit; unchecked: boolean } | { ok: false; error: unknown };

/** Partial previews are sent at most this often; each one repeats the summary so far. */
const PREVIEW_INTERVAL_MS = 300;

/**
 * Runs `produce` and streams the kit to the browser as it's written: preview
 * events, then the kit or an error (see KitStreamEvent). The response waits
 * for the first preview, so a failure before any output is still a plain
 * JSON error with the right status, which the browser's retry logic expects.
 * `finish` runs once, after the outcome is known (cache, refund, cleanup).
 */
async function streamedKit(
  request: Request,
  detailLevel: DetailLevel,
  produce: (hooks: GenerateHooks) => Promise<{ kit: StudyKit; unchecked: boolean }>,
  finish: (outcome: Outcome) => Promise<void>,
): Promise<Response> {
  const encoder = new TextEncoder();
  let output: ReadableStreamDefaultController<Uint8Array> | null = null;
  const early: string[] = [];
  const write = (event: KitStreamEvent) => {
    const line = `${JSON.stringify(event)}\n`;
    if (!output) return void early.push(line);
    try {
      output.enqueue(encoder.encode(line));
    } catch {
      output = null; // the browser went away
    }
  };

  let markStarted: () => void = () => {};
  const started = new Promise<null>((resolve) => (markStarted = () => resolve(null)));
  let lastPreview = "";
  let lastSentAt = 0;
  let pending: unknown = undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const sendPreview = (partial: unknown) => {
    pending = undefined;
    const preview = previewFromPartial(partial, detailLevel);
    const json = JSON.stringify(preview);
    if (json === lastPreview || (!preview.title && !preview.summary.tldr)) return;
    lastPreview = json;
    lastSentAt = Date.now();
    write({ type: "preview", preview });
    markStarted();
  };

  const hooks: GenerateHooks = {
    signal: request.signal,
    onPartial: (partial) => {
      if (Date.now() - lastSentAt >= PREVIEW_INTERVAL_MS) return sendPreview(partial);
      pending = partial;
      timer ??= setTimeout(() => {
        timer = undefined;
        if (pending !== undefined) sendPreview(pending);
      }, PREVIEW_INTERVAL_MS);
    },
    onReset: () => {
      clearTimeout(timer);
      timer = undefined;
      pending = undefined;
      if (lastPreview) write({ type: "reset" });
      lastPreview = "";
    },
    onAttemptFailed: (model, seconds) => void countModel(model, { failedAfter: seconds }),
    onChecking: (kit) => {
      // The kit is written; say so while its answers are checked.
      clearTimeout(timer);
      timer = undefined;
      pending = undefined;
      const preview = { ...previewFromPartial(kit, detailLevel), phase: "checking" as const };
      lastPreview = JSON.stringify(preview);
      lastSentAt = Date.now();
      write({ type: "preview", preview });
      markStarted();
    },
  };

  const job: Promise<Outcome> = produce(hooks).then(
    ({ kit, unchecked }) => ({ ok: true, kit, unchecked }),
    (error: unknown) => ({ ok: false, error }),
  );
  const settle = async (outcome: Outcome) => {
    clearTimeout(timer);
    pending = undefined;
    try {
      await finish(outcome);
    } catch (error) {
      console.error("[generate-study-kit] finish failed:", error instanceof Error ? error.message : error);
    }
  };

  const first = await Promise.race([started, job]);
  if (first) {
    // Settled before anything was streamed: answer with plain JSON.
    await settle(first);
    return first.ok ? kitResponse(first.kit, false, first.unchecked) : errorResponse(first.error);
  }

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      output = controller;
      for (const line of early.splice(0)) controller.enqueue(encoder.encode(line));
      void job.then(async (outcome) => {
        clearTimeout(timer);
        if (outcome.ok) {
          write({ type: "kit", kit: outcome.kit, cached: false, ...(outcome.unchecked ? { unchecked: true } : {}) });
        } else {
          const res = errorResponse(outcome.error);
          const body = (await res.json()) as ErrorBody;
          write({ type: "error", status: res.status, ...body });
        }
        await settle(outcome);
        try {
          output?.close();
        } catch {
          // already closed by the browser
        }
      });
    },
    cancel() {
      output = null;
    },
  });
  return new Response(stream, {
    headers: {
      "Content-Type": `${KIT_STREAM_TYPE}; charset=utf-8`,
      "Cache-Control": "no-store",
      "X-Accel-Buffering": "no",
    },
  });
}
