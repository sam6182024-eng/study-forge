import { z } from "zod";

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
});

export type StudyKit = z.infer<typeof studyKitSchema>;
export type Flashcard = StudyKit["flashcards"][number];
export type QuizQuestion = StudyKit["quiz"][number];

export type UploadPayloadFile = {
  name: string;
  mimeType: string;
  /** base64 data URL, e.g. data:application/pdf;base64,.... */
  data: string;
};

export const ACCEPTED_MIME_TYPES = [
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/webp",
] as const;

export const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB per file
export const MAX_TOTAL_BYTES = 18 * 1024 * 1024; // keep under Gemini's inline request limit
export const MAX_FILES = 10;
