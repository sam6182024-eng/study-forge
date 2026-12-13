import { rejectBots } from "@/lib/bot-check";
import { z } from "zod";
import { ACCEPTED_MIME_TYPES, MAX_FILE_BYTES } from "@/lib/schema";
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

const requestSchema = z.object({
  name: z.string().min(1).max(300),
  mimeType: z.enum(ACCEPTED_MIME_TYPES),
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
      return jsonError("Only PDF, PNG, JPG/JPEG and WEBP files are supported.", 400);
    }
    if (issue?.path[0] === "size") {
      return jsonError(`Files must be under ${MAX_FILE_BYTES / 1024 / 1024} MB.`, 413);
    }
    return jsonError("Invalid upload request.", 400);
  }

  try {
    const { key, isUserKey } = resolveApiKey(request);

    // Shared key only: refuse before the upload if this visitor can't generate
    // anyway, and cap upload sessions against storage abuse.
    if (!isUserKey) {
      const id = await limitKey(request);
      const allowance = await checkKitAllowance(id);
      const limited = allowance.ok ? await takeUpload(id) : allowance;
      if (!limited.ok) {
        return jsonError(
          allowance.ok
            ? `Too many uploads from you this hour. Try again in ${describeWait(limited.retryAfterSeconds)}, or use your own Gemini key.`
            : `You've generated ${kitCount(limited.limit)} this hour on the shared key. Try again in ${describeWait(limited.retryAfterSeconds)}, or use your own Gemini key.`,
          429,
          "visitor_limit",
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
          "Rate limit reached on the AI provider.",
          429,
          "rate_limited",
          error.retryAfterSeconds,
        );
      }
      if (isTemporaryStatus(error.status)) {
        return jsonError("The AI provider is having temporary trouble.", 503, "overloaded");
      }
      // Only when Google names the key; other 4xx are ordinary request errors.
      if (error.keyInvalid) {
        return jsonError("That Gemini API key was rejected by Google.", 401, "invalid_key");
      }
    }
    return jsonError("Couldn't start the upload. Please try again.", 502);
  }
}
