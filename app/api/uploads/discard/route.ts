import { z } from "zod";
import { MAX_FILES } from "@/lib/schema";
import { deleteFile, FILE_NAME_PATTERN, resolveApiKey } from "@/lib/gemini-files";

const requestSchema = z.object({
  fileNames: z.array(z.string().regex(FILE_NAME_PATTERN)).min(1).max(MAX_FILES),
});

/**
 * Deletes uploaded files the browser no longer needs: kept after a rate limit
 * for a retry, then abandoned (cancel, key switch, new files, tab closed).
 * Uses the same key the files were uploaded with, sent the usual way.
 */
export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }
  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: "Invalid file references." }, { status: 400 });
  }

  let key: string;
  try {
    key = resolveApiKey(request).key;
  } catch {
    return Response.json({ error: "No usable API key." }, { status: 400 });
  }

  // Best effort: files that are already gone are fine.
  await Promise.all([...new Set(parsed.data.fileNames)].map((name) => deleteFile(key, name)));
  return new Response(null, { status: 204 });
}
