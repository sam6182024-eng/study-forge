import { rejectBots } from "@/lib/bot-check";
import { z } from "zod";
import { MAX_FILE_BYTES, UPLOAD_MIME_TYPES } from "@/lib/schema";
import {
  GeminiFilesError,
  InvalidUserKeyError,
  isTemporaryStatus,
  MissingApiKeyError,
  resolveApiKey,
  startUploadSession,
} from "@/lib/gemini-files";
import { type ApiErrorCode } from "@/lib/retry";
import { checkKitAllowance, describeWait, kitCount, takeUpload } from "@/lib/visitor-limit";
import { limitKey } from "@/lib/limit-key";
import { BUDGET_MESSAGE, budgetLeft } from "@/lib/ai-budget";

const requestSchema = z.object({
  name: z.string().min(1).max(300),
  mimeType: z.enum(UPLOAD_MIME_TYPES),
  size: z.number().int().positive().max(MAX_FILE_BYTES),
});

function jsonError(
  message: string,
  status: number,
  code: ApiErrorCode = "other",
  retryAfterSeconds: number | null = null,
) {
  return Response.json(
    { error: message, code, retryAfterSeconds },
    {
      status,
      headers: retryAfterSeconds ? { "Retry-After": String(retryAfterSeconds) } : undefined,
    },
  );
}

/**
 * Opens a Gemini upload session for one file and returns its upload URL.
 * The browser then uploads the bytes directly to Google with that URL.
 */
export async function POST(request: Request) {
  const bot = await rejectBots();
  if (bot) return bot;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError("Request body must be valid JSON.", 400);
  }

  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    if (issue?.path[0] === "mimeType") {
      return jsonError("StudyForge can read PDFs, Word and PowerPoint files, and photos (PNG, JPG or WEBP). Save other files as a PDF first.", 400);
    }
    if (issue?.path[0] === "size") {
      return jsonError(`Each file must be under ${MAX_FILE_BYTES / 1024 / 1024} MB.`, 413);
    }
    return jsonError("Couldn't start the upload. Please try again.", 400);
  }

  try {
    const { key, isUserKey } = resolveApiKey(request);

    // Shared key only: refuse before the upload if this visitor can't generate
    // anyway, and cap upload sessions against storage abuse.
    if (!isUserKey) {
      // Nothing to upload for if today's kits are used up.
      const budget = await budgetLeft();
      if (!budget.ok) return jsonError(BUDGET_MESSAGE, 429, "daily_budget", budget.retryAfterSeconds);
      const who = await limitKey(request);
      const allowance = await checkKitAllowance(who);
      const limited = allowance.ok ? await takeUpload(who) : allowance;
      if (!limited.ok) {
        const wait = describeWait(limited.retryAfterSeconds);
        return jsonError(
          limited.network
            ? `Students on your network (often a whole school's Wi-Fi) have used this hour's kits for one network. Sign in to get your own limit, or try again in ${wait}.`
            : allowance.ok
              ? `Too many uploads from you this hour. Try again in ${wait}, or use your own Gemini key.`
              : `You've made ${kitCount(limited.limit)} this hour, the most StudyForge allows. Try again in ${wait}, or use your own Gemini key.`,
          429,
          limited.network ? "network_limit" : "visitor_limit",
          limited.retryAfterSeconds,
        );
      }
    }

    const uploadUrl = await startUploadSession(key, {
      size: parsed.data.size,
      mimeType: parsed.data.mimeType,
      displayName: parsed.data.name,
      // Google only sends CORS headers for the origin the session was opened for.
      origin: request.headers.get("origin") ?? new URL(request.url).origin,
    });
    return Response.json({ uploadUrl });
  } catch (error) {
    // Logs the message only: errors here never contain the API key.
    console.error("[uploads]", error instanceof Error ? error.message : error);
    if (error instanceof MissingApiKeyError) {
      return jsonError(
        "Server is missing GOOGLE_GENERATIVE_AI_API_KEY. Add it to .env.local and restart.",
        500,
      );
    }
    if (error instanceof InvalidUserKeyError) {
      return jsonError(error.message, 401, "invalid_key");
    }
    if (error instanceof GeminiFilesError) {
      if (error.status === 429) {
        return jsonError(
          "The free AI service is busy. StudyForge will try again in a moment.",
          429,
          "rate_limited",
          error.retryAfterSeconds,
        );
      }
      if (isTemporaryStatus(error.status)) {
        return jsonError("The AI service is having a short problem. StudyForge will try again in a moment.", 503, "overloaded");
      }
      // Only when Google names the key; other 4xx are ordinary request errors.
      if (error.keyInvalid) {
        return jsonError("Google didn't accept that Gemini API key. Check you copied all of it.", 401, "invalid_key");
      }
    }
    return jsonError("Couldn't start the upload. Please try again.", 502);
  }
}
