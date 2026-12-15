import { z } from "zod";

export const FEEDBACK_MOODS = ["love", "ok", "frustrated"] as const;
export const REPORT_REASONS = ["wrong", "confusing", "not-in-notes"] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

export const MAX_FEEDBACK_CHARS = 1000;

/** What the student had just done when they were asked to rate StudyForge. */
export const RATING_ACTIVITIES = ["flashcards", "exam"] as const;
export type RatingActivity = (typeof RATING_ACTIVITIES)[number];

const text = (max: number) => z.string().trim().max(max);

/** A message from the Feedback button. */
const feedbackSchema = z.object({
  type: z.literal("feedback"),
  message: text(MAX_FEEDBACK_CHARS).min(2),
  mood: z.enum(FEEDBACK_MOODS).optional(),
});

/** A 1-5 rating from the "How helpful was StudyForge?" popup, with an optional comment. */
const ratingSchema = z.object({
  type: z.literal("rating"),
  rating: z.number().int().min(1).max(5),
  comment: text(MAX_FEEDBACK_CHARS)
    .optional()
    .transform((c) => (c ? c : undefined)),
  activity: z.enum(RATING_ACTIVITIES),
});

/** A flashcard or quiz question a student flagged as wrong or confusing. */
const reportSchema = z.object({
  type: z.literal("report"),
  reason: z.enum(REPORT_REASONS),
  kitTitle: text(200),
  item: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("card"), front: text(2000), back: text(4000) }),
    z.object({
      kind: z.literal("question"),
      question: text(2000),
      options: z.array(text(1000)).max(6),
      correctIndex: z.number().int().min(0).max(5),
      explanation: text(4000),
    }),
  ]),
});

export const feedbackRequestSchema = z.discriminatedUnion("type", [feedbackSchema, reportSchema, ratingSchema]);
export type FeedbackRequest = z.infer<typeof feedbackRequestSchema>;
/** What the browser sends: a rating's comment may be left out. */
export type FeedbackInput = z.input<typeof feedbackRequestSchema>;
