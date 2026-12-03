import { google } from "@ai-sdk/google";
import {
  APICallError,
  generateObject,
  LoadAPIKeyError,
  NoObjectGeneratedError,
  type FilePart,
} from "ai";
import { z } from "zod";
import {
  ACCEPTED_MIME_TYPES,
  MAX_FILES,
  MAX_TOTAL_BYTES,
  studyKitSchema,
} from "@/lib/schema";

export const maxDuration = 60;

const requestSchema = z.object({
  files: z
    .array(
      z.object({
        name: z.string().max(300),
        mimeType: z.enum(ACCEPTED_MIME_TYPES),
        data: z.string().min(1),
      }),
    )
    .min(1, "Upload at least one file.")
    .max(MAX_FILES, `Upload at most ${MAX_FILES} files.`),
});

const INSTRUCTIONS = `You are StudyForge, an expert tutor and exam writer.
Study the attached material (PDF pages and/or images of notes, slides or textbooks) and build a study kit grounded ONLY in that material.

Rules:
- title: concise topic title detected from the material.
- summary.overview: a clear, well-organised overview for a student.
- summary.keyPoints: the most important takeaways, one sentence each.
- summary.keyTerms: important terms with short, precise definitions.
- flashcards: between 8 and 12 cards. Fronts are questions, prompts or terms; backs are concise answers.
- quiz: between 5 and 10 multiple-choice questions, each with 4 plausible options, exactly one correct.
  correctIndex is the ZERO-BASED index of the correct option. Vary the position of the correct answer.
  Each explanation says why the answer is correct.
- Use short unique ids such as "f1", "f2" and "q1", "q2".
- If the material is unreadable or empty, still return the best kit you can and say so in the overview.`;

function jsonError(message: string, status: number) {
  return Response.json({ error: message }, { status });
}

function stripDataUrl(data: string) {
  const comma = data.indexOf(",");
  return data.startsWith("data:") && comma !== -1 ? data.slice(comma + 1) : data;
}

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

  const fileParts: FilePart[] = parsed.data.files.map((file) => ({
    type: "file",
    data: stripDataUrl(file.data),
    mediaType: file.mimeType,
    filename: file.name,
  }));

  // base64 is ~4/3 the size of the raw bytes
  const approxBytes = fileParts.reduce(
    (sum, part) => sum + ((part.data as string).length * 3) / 4,
    0,
  );
  if (approxBytes > MAX_TOTAL_BYTES) {
    return jsonError(
      `Files are too large together (max ${Math.round(MAX_TOTAL_BYTES / 1024 / 1024)} MB).`,
      413,
    );
  }

  try {
    const { object } = await generateObject({
      model: google("gemini-3.5-flash-lite"),
      schema: studyKitSchema,
      schemaName: "StudyKit",
      instructions: INSTRUCTIONS,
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

    // Normalise: guarantee unique ids and drop quiz items with an invalid answer index.
    const kit = {
      ...object,
      flashcards: object.flashcards.map((card, i) => ({ ...card, id: `f${i + 1}` })),
      quiz: object.quiz
        .filter((q) => q.correctIndex >= 0 && q.correctIndex < q.options.length)
        .map((q, i) => ({ ...q, id: `q${i + 1}` })),
    };

    if (kit.quiz.length === 0) {
      return jsonError("The model returned an unusable quiz. Please try again.", 502);
    }

    return Response.json({ kit });
  } catch (error) {
    console.error("[generate-study-kit]", error);

    if (LoadAPIKeyError.isInstance(error)) {
      return jsonError(
        "Server is missing GOOGLE_GENERATIVE_AI_API_KEY. Add it to .env.local and restart.",
        500,
      );
    }
    if (NoObjectGeneratedError.isInstance(error)) {
      return jsonError(
        "The AI couldn't produce a valid study kit from these files. Try clearer or fewer files.",
        502,
      );
    }
    if (APICallError.isInstance(error)) {
      const status = error.statusCode ?? 502;
      if (status === 429) {
        return jsonError("Rate limit reached on the AI provider. Wait a moment and retry.", 429);
      }
      if (status === 400) {
        return jsonError(
          "The AI provider rejected the files. Make sure they are valid, readable PDFs or images.",
          400,
        );
      }
      return jsonError(`AI provider error: ${error.message}`, 502);
    }
    return jsonError("Something went wrong while generating your study kit.", 500);
  }
}
