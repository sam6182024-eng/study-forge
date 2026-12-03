import { createGoogleGenerativeAI, google } from "@ai-sdk/google";
import {
  APICallError,
  generateObject,
  LoadAPIKeyError,
  NoObjectGeneratedError,
  RetryError,
  type FilePart,
} from "ai";
import { z } from "zod";
import {
  ACCEPTED_MIME_TYPES,
  MAX_FILE_BYTES,
  MAX_FILES,
  MAX_TOTAL_BYTES,
  normaliseKit,
  studyKitSchema,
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
import { parseRetryAfterSeconds, type ApiErrorCode } from "@/lib/retry";
import { FAKE_429_HEADER } from "@/lib/dev-fake-429";
import { describeWait, kitCount, takeKit, visitorId } from "@/lib/visitor-limit";

// Large documents can take a while for the model to read.
export const maxDuration = 300;

const requestSchema = z.object({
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

const INSTRUCTIONS = `You are StudyForge, an expert tutor and exam writer.
Study the attached material (PDF pages and/or images of notes, slides or textbooks) and build a study kit grounded ONLY in that material.

Be detailed and specific. A student should be able to revise from this kit without the original material,
so include the actual facts, figures, names, dates, formulas, steps, causes and examples from the material,
not vague descriptions of what it "discusses". Cover all of the material, not just the first part.
Scale the amount to the material: a short handout gets the lower end of each range, a long chapter or
several files get the upper end.

Rules:
- title: concise topic title detected from the material.
- summary.overview: 3 to 5 paragraphs separated by blank lines: what the material covers, its main ideas,
  how they connect, and why they matter.
- summary.sections: one entry per major topic or section of the material, in the material's order
  (usually 3 to 8). Each has a heading and 1 to 3 detailed paragraphs with that part's specific content.
- summary.keyPoints: 6 to 15 of the most important takeaways, 1–2 specific sentences each.
- summary.keyTerms: 6 to 20 important terms, each with a precise 1–2 sentence definition and a short
  example where it helps.
- flashcards: 12 to 25 cards. Mix kinds: definitions, explaining why or how, cause and effect, comparing
  two ideas, applying a concept, and formulas or key figures. Fronts are specific questions, not bare
  topic names. Backs are complete answers in 1–3 sentences with the reason or an example where it helps.
- quiz: 10 to 20 multiple-choice questions, each with 4 plausible options and exactly one correct.
  Mix straightforward recall with questions that test understanding and application (scenarios,
  "which best explains", calculations where the material has them). Wrong options should be believable
  misconceptions, not obviously silly. correctIndex is the ZERO-BASED index of the correct option; vary
  its position. Each explanation says why the answer is right and briefly why each other option is wrong.
- learningPoints: break the material into 4 to 10 distinct, numbered learning objectives that together cover it.
  id is "LP-1", "LP-2", ... and number is 1, 2, ... in teaching order.
  title is a short, specific concept name. objective is 1–2 sentences stating what the student must be able
  to do (use measurable verbs: explain, calculate, compare, identify...). keyExplanation teaches only that
  concept in 2 to 4 paragraphs separated by blank lines: what it is, how and why it works, and common
  mistakes or misconceptions. example is a concrete worked example, calculation or real-world application,
  step by step where that helps.
  miniQuiz has exactly 3 multiple-choice questions, each with exactly 4 options, that test ONLY that learning
  point (not other points). correctIndex is zero-based; vary its position. Each explanation says why the
  answer is right and why the other options are wrong.
- Use short unique ids such as "f1", "f2" and "q1", "q2".
- If the material is unreadable or empty, still return the best kit you can and say so in the overview.

Symbols, formulas and math (applies to every field):
- Write simple subscripts, superscripts, chemical formulas and symbols directly as Unicode characters,
  never as LaTeX: H₂O, CO₂, 3 H₂SO₄, SO₄²⁻, Fe³⁺, x², 10⁻³ m, →, ⇌, Δ, ±, °, ≈, ≤, ≥, ×, ÷, µ, π, θ, √.
  For example write "3 H₂SO₄", never "$3 \\text{H}_2\\text{SO}_4$".
  Do this even when the source writes them in plain text: "C6H12O6" becomes C₆H₁₂O₆, "O2" becomes O₂,
  "x^2" becomes x², "->" becomes →, "+/-" becomes ±, "deg C" becomes °C.
- Use LaTeX only for what Unicode can't show clearly: fractions, roots of expressions, integrals, sums,
  limits, matrices and multi-level exponents. Wrap it in $...$ inline, or $$...$$ for an equation on its
  own. Never use \\text{} around chemical formulas, and never write LaTeX commands outside the $ signs.
- Because $ marks math, write money with a currency word or code instead (e.g. "5 dollars", "USD 5").`;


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

/** Rate limits, overload and other 5xx are temporary: the browser counts down and retries. */
const isTemporary = isTemporaryStatus;

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError("Request body must be valid JSON.", 400);
  }

  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const message =
      issue?.path.includes("mimeType")
        ? "Only PDF, PNG, JPG/JPEG and WEBP files are supported."
        : (issue?.message ?? "Invalid request.");
    return jsonError(message, 400);
  }

  // Dev-only fake 429 (see lib/dev-fake-429.ts): answer with a fake 429
  // before touching Gemini or the files, so a retry can reuse the uploads.
  const fakeWait = request.headers.get(FAKE_429_HEADER);
  if (process.env.NODE_ENV === "development" && fakeWait) {
    return jsonError(
      "Rate limit reached on the AI provider. (fake, dev only)",
      429,
      "rate_limited",
      Math.max(1, Math.min(90, Number(fakeWait) || 8)),
    );
  }

  const refs = parsed.data.files;
  const fileNames = [...new Set(refs.map((f) => f.fileName))];
  let key: string | null = null;
  // On a temporary failure the files stay with Google so a retry can reuse them.
  let keepFiles = false;
  /** Undoes this request's charge against the visitor's hourly allowance. */
  let refund: (() => Promise<void>) | undefined;
  let succeeded = false;

  try {
    const resolved = resolveApiKey(request);
    key = resolved.key;
    const activeKey = key;

    // Per-visitor allowance on the shared key (own keys spend their own quota).
    if (!resolved.isUserKey) {
      // Checked and charged in one step so parallel requests can't slip past
      // the limit; refunded below if no kit comes out of it.
      const allowance = await takeKit(visitorId(request));
      if (!allowance.ok) {
        return jsonError(
          `You've generated ${kitCount(allowance.limit)} this hour on the shared key. Try again in ${describeWait(allowance.retryAfterSeconds)}, or use your own Gemini key.`,
          429,
          "visitor_limit",
          allowance.retryAfterSeconds,
        );
      }
      refund = allowance.refund;
    }

    // Look every file up with the key: this proves it was uploaded to that
    // project, and gives us its real type and size rather than trusting the client.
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

    // Files API URLs are passed to Gemini by reference; the SDK doesn't download them.
    const fileParts: FilePart[] = uploaded.map((file, i) => ({
      type: "file",
      data: new URL(file.uri),
      mediaType: file.mimeType,
      filename: refs[i].name,
    }));

    const provider = resolved.isUserKey ? createGoogleGenerativeAI({ apiKey: key }) : google;

    const { object } = await generateObject({
      model: provider("gemini-3.5-flash-lite"),
      schema: studyKitSchema,
      schemaName: "StudyKit",
      instructions: INSTRUCTIONS,
      // No silent server-side retries: the browser shows a countdown and retries visibly.
      maxRetries: 0,
      messages: [
        {
          role: "user",
          content: [
            {
              type: "text",
              text: `Create a study kit from these ${fileParts.length} file(s): ${parsed.data.files
                .map((f) => f.name)
                .join(", ")}.`,
            },
            ...fileParts,
          ],
        },
      ],
    });

    // Count limits and answer-index checks happen here because Gemini can't
    // take them in the schema; this also gives cards and questions unique ids.
    const kit = normaliseKit(object);

    if (kit.quiz.length === 0 || kit.flashcards.length === 0) {
      return jsonError("The model returned an unusable study kit. Please try again.", 502);
    }

    succeeded = true;
    return Response.json({ kit });
  } catch (caught) {
    // Unwrap in case the SDK ever retries internally and wraps the last failure.
    const error = RetryError.isInstance(caught) ? caught.lastError : caught;
    // Log message and status only; request details can include file references.
    console.error(
      "[generate-study-kit]",
      APICallError.isInstance(error) ? `${error.statusCode} ${error.message}` : error instanceof Error ? error.message : error,
    );

    if (LoadAPIKeyError.isInstance(error) || error instanceof MissingApiKeyError) {
      return jsonError(
        "Server is missing GOOGLE_GENERATIVE_AI_API_KEY. Add it to .env.local and restart.",
        500,
      );
    }
    if (error instanceof InvalidUserKeyError) {
      return jsonError(error.message, 401, "invalid_key");
    }
    if (NoObjectGeneratedError.isInstance(error)) {
      return jsonError(
        "The AI couldn't produce a valid study kit from these files. Try clearer or fewer files.",
        502,
      );
    }
    if (APICallError.isInstance(error)) {
      const status = error.statusCode ?? 502;
      if (isTemporary(status)) {
        keepFiles = true;
        return status === 429
          ? jsonError(
              "Rate limit reached on the AI provider.",
              429,
              "rate_limited",
              parseRetryAfterSeconds(error.responseHeaders, error.responseBody),
            )
          : jsonError("The AI provider is having temporary trouble.", 503, "overloaded");
      }
      // Only when Google names the key: other 403s (model or project access) are not key problems.
      if (isInvalidKeyError(`${error.message} ${error.responseBody ?? ""}`)) {
        return jsonError("That Gemini API key was rejected by Google.", 401, "invalid_key");
      }
      if (status === 400 && /schema/i.test(error.message)) {
        // Our output schema was rejected, not the user's files: a server-side bug.
        return jsonError("Gemini rejected the study kit format. This is a bug in StudyForge.", 500);
      }
      if (status === 400) {
        return jsonError(
          "The AI provider rejected the files. Make sure they are valid, readable PDFs or images.",
          400,
        );
      }
      return jsonError(`AI provider error: ${error.message}`, 502);
    }
    if (error instanceof GeminiFilesError) {
      if (isTemporary(error.status)) {
        keepFiles = true;
        return error.status === 429
          ? jsonError("Rate limit reached on the AI provider.", 429, "rate_limited", error.retryAfterSeconds)
          : jsonError("The AI provider is having temporary trouble.", 503, "overloaded");
      }
      if (error.keyInvalid) {
        return jsonError("That Gemini API key was rejected by Google.", 401, "invalid_key");
      }
      return jsonError(error.message, 502);
    }
    return jsonError("Something went wrong while generating your study kit.", 500);
  } finally {
    // Only kits actually delivered count against the visitor's allowance.
    if (!succeeded) await refund?.();
    // The kit is saved in the browser, so Google's copies aren't needed any more.
    if (key && !keepFiles) {
      const k = key;
      await Promise.all(fileNames.map((name) => deleteFile(k, name)));
    }
  }
}
