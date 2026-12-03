import { z } from "zod";
import { ACCEPTED_MIME_TYPES, MAX_FILE_BYTES } from "@/lib/schema";
import {
  GeminiFilesError,
  MissingApiKeyError,
  startUploadSession,
} from "@/lib/gemini-files";

const requestSchema = z.object({
  name: z.string().min(1).max(300),
  mimeType: z.enum(ACCEPTED_MIME_TYPES),
  size: z.number().int().positive().max(MAX_FILE_BYTES),
});

function jsonError(message: string, status: number) {
  return Response.json({ error: message }, { status });
}

/**
 * Opens a Gemini upload session for one file and returns its upload URL.
 * The browser then uploads the bytes directly to Google with that URL.
 */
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
    if (issue?.path[0] === "mimeType") {
      return jsonError("Only PDF, PNG, JPG/JPEG and WEBP files are supported.", 400);
    }
    if (issue?.path[0] === "size") {
      return jsonError(`Files must be under ${MAX_FILE_BYTES / 1024 / 1024} MB.`, 413);
    }
    return jsonError("Invalid upload request.", 400);
  }

  try {
    const uploadUrl = await startUploadSession({
      size: parsed.data.size,
      mimeType: parsed.data.mimeType,
      displayName: parsed.data.name,
      // Google only sends CORS headers for the origin the session was opened for.
      origin: request.headers.get("origin") ?? new URL(request.url).origin,
    });
    return Response.json({ uploadUrl });
  } catch (error) {
    console.error("[uploads]", error);
    if (error instanceof MissingApiKeyError) {
      return jsonError(
        "Server is missing GOOGLE_GENERATIVE_AI_API_KEY. Add it to .env.local and restart.",
        500,
      );
    }
    if (error instanceof GeminiFilesError && error.status === 429) {
      return jsonError("Upload rate limit reached. Wait a moment and retry.", 429);
    }
    return jsonError("Couldn't start the upload. Please try again.", 502);
  }
}
