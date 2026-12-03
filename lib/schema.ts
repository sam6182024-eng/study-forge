import { z } from "zod";

// Gemini refuses schemas with too many states, and length limits on arrays
// nested inside arrays (plus number bounds) blow that up. So these nested
// shapes carry no bounds: the prompt asks for 3 questions x 4 options, and the
// API route enforces it after generation (see normaliseLearningPoints).
const miniQuestionSchema = z.object({
  question: z.string(),
  options: z.array(z.string()).describe("Exactly 4 answer choices."),
  correctIndex: z.number().int().describe("Zero-based index into options of the correct answer."),
  explanation: z.string().describe("Why the correct answer is right."),
});

const learningPointSchema = z.object({
  id: z.string().describe('"LP-1", "LP-2", ... in order.'),
  number: z.number().int().describe("1, 2, 3, ... in order."),
  title: z.string().describe("Short, specific concept title."),
  objective: z
    .string()
    .describe("1–2 sentence measurable learning objective: what the student must be able to do."),
  keyExplanation: z.string().describe("Concise, focused explanation of this single concept."),
  miniQuiz: z
    .array(miniQuestionSchema)
    .describe("Exactly 3 questions that test ONLY this learning point."),
});

const learningPointsSchema = z
  .array(learningPointSchema)
  .describe("4 to 8 distinct, numbered learning objectives covering the material.");

export const MINI_QUIZ_LENGTH = 3;

/**
 * Keeps only well-formed mini-quiz questions (2–6 options, valid answer
 * index), at most 3 per point, drops points left with none, and renumbers
 * ids and numbers to match display order.
 */
export function normaliseLearningPoints<T extends { learningPoints: LearningPoint[] }>(kit: T): T {
  const learningPoints = kit.learningPoints
    .map((lp) => ({
      ...lp,
      miniQuiz: lp.miniQuiz
        .filter(
          (q) =>
            q.options.length >= 2 &&
            q.options.length <= 6 &&
            Number.isInteger(q.correctIndex) &&
            q.correctIndex >= 0 &&
            q.correctIndex < q.options.length,
        )
        .slice(0, MINI_QUIZ_LENGTH),
    }))
    .filter((lp) => lp.miniQuiz.length > 0)
    .map((lp, i) => ({ ...lp, id: `LP-${i + 1}`, number: i + 1 }));
  return { ...kit, learningPoints };
}

export const studyKitSchema = z.object({
  title: z
    .string()
    .describe("A concise topic title (max ~8 words) detected from the material."),
  summary: z.object({
    overview: z
      .string()
      .describe("A clear 1–3 paragraph overview of the material."),
    keyPoints: z
      .array(z.string())
      .min(3)
      .max(10)
      .describe("The most important takeaways, one sentence each."),
    keyTerms: z
      .array(
        z.object({
          term: z.string(),
          definition: z.string(),
        }),
      )
      .min(3)
      .max(14)
      .describe("Glossary of important terms with short definitions."),
  }),
  flashcards: z
    .array(
      z.object({
        id: z.string(),
        front: z.string().describe("A question, prompt or term."),
        back: z.string().describe("The concise answer or explanation."),
      }),
    )
    .min(8)
    .max(12),
  quiz: z
    .array(
      z.object({
        id: z.string(),
        question: z.string(),
        options: z
          .array(z.string())
          .min(2)
          .max(6)
          .describe("Answer choices, usually 4."),
        correctIndex: z
          .number()
          .int()
          .min(0)
          .describe("Zero-based index into options of the correct answer."),
        explanation: z
          .string()
          .describe("Why the correct answer is right and the others are not."),
      }),
    )
    .min(5)
    .max(10),
  learningPoints: learningPointsSchema,
});

/**
 * What Gemini must return. Kits saved or exported before learning points
 * existed lack them, so storage and imports accept a missing array.
 */
export const storedKitSchema = studyKitSchema.extend({
  learningPoints: learningPointsSchema.default([]),
});

export type StudyKit = z.infer<typeof studyKitSchema>;
export type Flashcard = StudyKit["flashcards"][number];
export type QuizQuestion = StudyKit["quiz"][number];
export type LearningPoint = StudyKit["learningPoints"][number];
export type MiniQuestion = LearningPoint["miniQuiz"][number];

/** A file the browser has already uploaded to the Gemini Files API. */
export type UploadedFileRef = {
  /** Original file name, shown to the model and saved with the kit. */
  name: string;
  /** Google's resource name, e.g. "files/abc123". */
  fileName: string;
  mimeType: string;
};

export const ACCEPTED_MIME_TYPES = [
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/webp",
] as const;

// Files go straight from the browser to the Gemini Files API, so these are
// Gemini's limits rather than this server's: PDFs are capped at 50 MB.
export const MAX_FILE_BYTES = 50 * 1024 * 1024;
export const MAX_TOTAL_BYTES = 100 * 1024 * 1024;
export const MAX_FILES = 10;
