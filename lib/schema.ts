import { z } from "zod";

// Gemini refuses schemas with "too many states". Array length limits, number
// bounds and long descriptions all add states, so the schema sent to Gemini
// has none of them and short descriptions; the detailed guidance lives in the
// prompt, and normaliseKit enforces the limits after generation.

const miniQuestionSchema = z.object({
  question: z.string(),
  options: z.array(z.string()).describe("4 answer choices."),
  correctIndex: z.number().int().describe("Zero-based index of the correct option."),
  explanation: z.string().describe("Why it is right and the others are wrong."),
});

const learningPointSchema = z.object({
  id: z.string().describe('"LP-1", "LP-2", ...'),
  number: z.number().int(),
  title: z.string(),
  objective: z.string(),
  keyExplanation: z.string().describe("2-4 paragraphs."),
  example: z.string().describe("A worked example or application."),
  miniQuiz: z.array(miniQuestionSchema).describe("Exactly 3 questions."),
});

const summarySectionsSchema = z.array(
  z.object({
    heading: z.string(),
    content: z.string().describe("1-3 detailed paragraphs."),
  }),
);

const summarySchema = z.object({
  overview: z.string().describe("3-5 paragraphs."),
  sections: summarySectionsSchema,
  keyPoints: z.array(z.string()),
  keyTerms: z.array(z.object({ term: z.string(), definition: z.string() })),
});

const flashcardSchema = z.object({
  id: z.string(),
  front: z.string(),
  back: z.string(),
});

const quizQuestionSchema = z.object({
  id: z.string(),
  question: z.string(),
  options: z.array(z.string()).describe("4 answer choices."),
  correctIndex: z.number().int().describe("Zero-based index of the correct option."),
  explanation: z.string().describe("Why it is right and the others are wrong."),
});

/** What Gemini must return. */
export const studyKitSchema = z.object({
  title: z.string(),
  summary: summarySchema,
  flashcards: z.array(flashcardSchema),
  quiz: z.array(quizQuestionSchema),
  learningPoints: z.array(learningPointSchema),
});

/** Upper limits, enforced after generation by normaliseKit. */
export const KIT_LIMITS = {
  keyPoints: 15,
  keyTerms: 20,
  sections: 10,
  flashcards: 25,
  quiz: 20,
  learningPoints: 10,
  miniQuiz: 3,
} as const;

export const MINI_QUIZ_LENGTH = KIT_LIMITS.miniQuiz;

/** A multiple-choice question with 2-6 options and a valid answer index. */
function wellFormed(q: { options: string[]; correctIndex: number }) {
  return (
    q.options.length >= 2 &&
    q.options.length <= 6 &&
    Number.isInteger(q.correctIndex) &&
    q.correctIndex >= 0 &&
    q.correctIndex < q.options.length
  );
}

/**
 * Keeps only well-formed mini-quiz questions, at most 3 per point, drops
 * points left with none, and renumbers ids and numbers to match display order.
 */
export function normaliseLearningPoints<T extends { learningPoints: LearningPoint[] }>(kit: T): T {
  const learningPoints = kit.learningPoints
    .map((lp) => ({ ...lp, miniQuiz: lp.miniQuiz.filter(wellFormed).slice(0, MINI_QUIZ_LENGTH) }))
    .filter((lp) => lp.miniQuiz.length > 0)
    .slice(0, KIT_LIMITS.learningPoints)
    .map((lp, i) => ({ ...lp, id: `LP-${i + 1}`, number: i + 1 }));
  return { ...kit, learningPoints };
}

/**
 * Cleans up a freshly generated kit: trims every list to KIT_LIMITS, drops
 * malformed quiz questions and empty items, and gives cards and questions
 * fresh unique ids.
 */
export function normaliseKit(kit: StudyKit): StudyKit {
  const filled = (s: string) => s.trim().length > 0;
  return normaliseLearningPoints({
    ...kit,
    summary: {
      ...kit.summary,
      sections: kit.summary.sections
        .filter((s) => filled(s.heading) && filled(s.content))
        .slice(0, KIT_LIMITS.sections),
      keyPoints: kit.summary.keyPoints.filter(filled).slice(0, KIT_LIMITS.keyPoints),
      keyTerms: kit.summary.keyTerms
        .filter((t) => filled(t.term) && filled(t.definition))
        .slice(0, KIT_LIMITS.keyTerms),
    },
    flashcards: kit.flashcards
      .filter((c) => filled(c.front) && filled(c.back))
      .slice(0, KIT_LIMITS.flashcards)
      .map((card, i) => ({ ...card, id: `f${i + 1}` })),
    quiz: kit.quiz
      .filter(wellFormed)
      .slice(0, KIT_LIMITS.quiz)
      .map((q, i) => ({ ...q, id: `q${i + 1}` })),
  });
}

/**
 * Validates kits loaded from an imported file. Kits made before learning
 * points, summary sections or worked examples existed lack them, so those
 * default to empty.
 */
export const storedKitSchema = studyKitSchema.extend({
  summary: summarySchema.extend({ sections: summarySectionsSchema.default([]) }),
  flashcards: z.array(flashcardSchema).min(1),
  quiz: z
    .array(
      quizQuestionSchema.extend({
        options: z.array(z.string()).min(2).max(6),
        correctIndex: z.number().int().min(0),
      }),
    )
    .min(1),
  learningPoints: z
    .array(learningPointSchema.extend({ example: z.string().default("") }))
    .default([]),
});

/** Fills in fields that older saved kits don't have (no validation). */
export function upgradeStoredKit(kit: StudyKit): StudyKit {
  const summary = kit.summary ?? { overview: "", sections: [], keyPoints: [], keyTerms: [] };
  return {
    ...kit,
    summary: { ...summary, sections: Array.isArray(summary.sections) ? summary.sections : [] },
    learningPoints: Array.isArray(kit.learningPoints)
      ? kit.learningPoints.map((lp) => ({
          ...lp,
          example: typeof lp.example === "string" ? lp.example : "",
        }))
      : [],
  };
}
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

/** How much the kit covers: Cram (quick) or Standard (detailed). */
export const DETAIL_LEVELS = ["cram", "standard"] as const;
export type DetailLevel = (typeof DETAIL_LEVELS)[number];

/** Longest text a student can paste. */
export const MAX_PASTE_CHARS = 15_000;
/** Longest text the API accepts (text extracted from up to MAX_PAGES PDF pages). */
export const MAX_TEXT_CHARS = 60_000;
/** Most PDF pages (plus images, one page each) per generation. */
export const MAX_PAGES = 15;
