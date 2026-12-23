import { z } from "zod";

/** How much the kit covers: Cram (quick) or Standard (detailed). */
export const DETAIL_LEVELS = ["cram", "standard"] as const;
export type DetailLevel = (typeof DETAIL_LEVELS)[number];

/** Optional ways to steer a kit. Each is a fixed, tested prompt (see lib/ai/prompt.ts). */
export const KIT_STYLES = ["simple", "examples", "exam"] as const;
export type KitStyle = (typeof KIT_STYLES)[number];
export const KIT_STYLE_LABELS: Record<KitStyle, string> = {
  simple: "Explain simply",
  examples: "More examples",
  exam: "Exam focus",
};

/** "Focus on": what to cover, such as "chapter 3". Short on purpose: a topic, not instructions. */
export const MAX_FOCUS_CHARS = 80;

/** How a kit is made beyond its detail level. Empty means "the whole material, default style". */
export type KitOptions = { styles: KitStyle[]; focus: string };
export const NO_KIT_OPTIONS: KitOptions = { styles: [], focus: "" };

/** Known styles only, each once, in a fixed order (so the same choice gives the same cache key). */
export function cleanStyles(styles: readonly string[]): KitStyle[] {
  return KIT_STYLES.filter((s) => styles.includes(s));
}

/** One line of plain text: no control characters, quotes, brackets or angle brackets, at most MAX_FOCUS_CHARS. */
export function cleanFocus(focus: string) {
  return focus
    .replace(/[\u0000-\u001f\u007f"`<>{}[\]\\]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_FOCUS_CHARS)
    .trim();
}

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

const keyTermSchema = z.object({ term: z.string(), definition: z.string() });
const confusedTermSchema = z.object({ termA: z.string(), termB: z.string(), difference: z.string() });

const summarySchema = z.object({
  tldr: z.string().describe("Big picture in 2 plain sentences."),
  sections: z.array(
    z.object({
      heading: z.string(),
      bullets: z.array(z.string()).describe("Specific facts; **bold** key terms."),
      processFlow: z.string().describe('Steps joined by " → ", or "".'),
    }),
  ),
  confusedTerms: z.array(confusedTermSchema),
  memoryTricks: z.array(z.string()),
  keyTerms: z.array(keyTermSchema),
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
  explanation: z.string().describe("1-2 sentences: why the answer is right."),
  topic: z.string().describe("Exact heading of the summary section it tests."),
});

/** What the AI must return. */
/** The title the AI gives material with nothing to study in it (see lib/ai/prompt.ts). Never shown. */
export const NOT_STUDY_MATERIAL = "NOT_STUDY_MATERIAL";

export const studyKitSchema = z.object({
  title: z.string(),
  summary: summarySchema,
  flashcards: z.array(flashcardSchema),
  quiz: z.array(quizQuestionSchema),
  learningPoints: z.array(learningPointSchema),
});

export type GeneratedKit = z.infer<typeof studyKitSchema>;
export type SummarySection = GeneratedKit["summary"]["sections"][number];
export type ConfusedTerms = z.infer<typeof confusedTermSchema>;

/** The summary as saved: generated fields, plus the detail level and fields older kits used. */
export type Summary = GeneratedKit["summary"] & {
  detailLevel?: DetailLevel;
  /** Styles the kit was made with, if any. */
  styles?: KitStyle[];
  /** What the kit focuses on, if the student said. */
  focus?: string;
  /** Kits made before the TL;DR format: 3-5 overview paragraphs. */
  overview?: string;
  /** Kits made before the TL;DR format: key takeaways. */
  keyPoints?: string[];
};

/**
 * Where in the student's file an item comes from, such as "PDF page 12". Found by the browser after
 * the kit is made (lib/page-refs.ts), never by the AI, and missing when it isn't sure.
 */
type Paged = { page?: string };

export type StudyKit = Omit<GeneratedKit, "summary" | "flashcards" | "quiz" | "learningPoints"> & {
  summary: Summary;
  flashcards: (GeneratedKit["flashcards"][number] & Paged)[];
  quiz: (GeneratedKit["quiz"][number] & Paged)[];
  learningPoints: LearningPoint[];
};

/** Upper limits, enforced after generation by normaliseKit. */
export const KIT_LIMITS = {
  sections: 10,
  bullets: 10,
  confusedTerms: 6,
  memoryTricks: 3,
  keyTerms: 20,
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

const filled = (s: string) => s.trim().length > 0;

/** An option that points at the others ("all of the above", "both A and B") must keep its place. */
const POSITIONAL = /\b(above|below)\b|\bboth [A-D]\b|\b[A-D] and [A-D]\b/i;

/**
 * Shuffles a question's options and moves correctIndex with them. Models put the answer in the
 * second or third place far more often than chance (and almost never last), so a student could
 * guess. The order comes from the question's own text, so the same question always gets the same order.
 */
export function shuffleOptions<Q extends { question: string; options: string[]; correctIndex: number }>(q: Q): Q {
  if (q.options.some((o) => POSITIONAL.test(o))) return q;
  // FNV-1a hash of the question as the seed, then a small PRNG (mulberry32) for Fisher-Yates.
  let seed = 2166136261;
  for (const ch of q.question + q.options.join("|")) seed = Math.imul(seed ^ ch.charCodeAt(0), 16777619);
  const random = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const order = q.options.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return { ...q, options: order.map((i) => q.options[i]), correctIndex: order.indexOf(q.correctIndex) };
}

/** Normalises a process flow to "A → B → C", or "" if it isn't a sequence. */
function cleanFlow(flow: string) {
  const steps = flow
    .split(/\s*(?:→|->|=>|⟶)\s*/)
    .map((s) => s.trim())
    .filter(Boolean);
  return steps.length >= 2 ? steps.join(" → ") : "";
}

/**
 * Cleans up a freshly generated kit: trims every list to KIT_LIMITS, drops
 * malformed quiz questions and empty items, gives cards and questions fresh
 * unique ids, shuffles answer options, and records the detail level (and any style or focus) it was made with.
 */
export function normaliseKit(
  kit: GeneratedKit,
  detailLevel: DetailLevel,
  options: KitOptions = NO_KIT_OPTIONS,
): StudyKit {
  const { summary } = kit;
  const fresh = normaliseLearningPoints({
    ...kit,
    summary: {
      tldr: summary.tldr.trim(),
      detailLevel,
      ...(options.styles.length ? { styles: options.styles } : {}),
      ...(options.focus ? { focus: options.focus } : {}),
      sections: summary.sections
        .map((s) => ({
          heading: s.heading.trim(),
          bullets: s.bullets.filter(filled).slice(0, KIT_LIMITS.bullets),
          processFlow: cleanFlow(s.processFlow ?? ""),
        }))
        .filter((s) => filled(s.heading) && (s.bullets.length > 0 || s.processFlow))
        .slice(0, KIT_LIMITS.sections),
      confusedTerms: summary.confusedTerms
        .filter((c) => filled(c.termA) && filled(c.termB) && filled(c.difference))
        .slice(0, KIT_LIMITS.confusedTerms),
      memoryTricks: summary.memoryTricks.filter(filled).slice(0, KIT_LIMITS.memoryTricks),
      keyTerms: summary.keyTerms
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
      .map((q, i) => shuffleOptions({ ...q, id: `q${i + 1}`, topic: matchTopic(q.topic, summary.sections) })),
  });
  return {
    ...fresh,
    learningPoints: fresh.learningPoints.map((lp) => ({ ...lp, miniQuiz: lp.miniQuiz.map(shuffleOptions) })),
  };
}

/** The section heading a question's topic names (ignoring case and spacing), or "" if none. */
function matchTopic(topic: string | undefined, sections: { heading: string }[]) {
  const key = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const wanted = key(topic ?? "");
  if (!wanted) return "";
  return sections.find((s) => key(s.heading) === wanted)?.heading.trim() ?? "";
}

/** A file name can be 300 characters. An odd value is dropped rather than refusing the whole kit. */
const page = z.string().max(400).optional().catch(undefined);

/**
 * Validates kits from outside the app's own fresh generations: imported files,
 * shared links and the server cache. Accepts the current summary format and
 * the older one (overview paragraphs, sections with `content`, key points);
 * run the result through upgradeStoredKit.
 */
export const storedKitSchema = z.object({
  title: z.string(),
  summary: z.object({
    tldr: z.string().default(""),
    detailLevel: z.enum(DETAIL_LEVELS).optional(),
    styles: z.array(z.enum(KIT_STYLES)).max(KIT_STYLES.length).optional(),
    focus: z.string().max(MAX_FOCUS_CHARS).optional(),
    overview: z.string().optional(),
    keyPoints: z.array(z.string()).optional(),
    sections: z
      .array(
        z.object({
          heading: z.string(),
          bullets: z.array(z.string()).optional(),
          content: z.string().optional(),
          processFlow: z.string().optional(),
        }),
      )
      .default([]),
    confusedTerms: z.array(confusedTermSchema).default([]),
    memoryTricks: z.array(z.string()).default([]),
    keyTerms: z.array(keyTermSchema).default([]),
  }),
  flashcards: z.array(flashcardSchema.extend({ page })).min(1),
  quiz: z
    .array(
      quizQuestionSchema.extend({
        options: z.array(z.string()).min(2).max(6),
        correctIndex: z.number().int().min(0),
        // Kits made before exam topics existed.
        topic: z.string().default(""),
        page,
      }),
    )
    .min(1),
  learningPoints: z
    .array(
      learningPointSchema.extend({
        example: z.string().default(""),
        miniQuiz: z.array(miniQuestionSchema.extend({ page })),
      }),
    )
    .default([]),
});

/** Splits blank-line-separated paragraphs. */
function paragraphs(text: string) {
  return text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
}

const list = <T,>(value: T[] | undefined): T[] => (Array.isArray(value) ? value : []);

type LooseSection = { heading?: string; bullets?: string[]; content?: string; processFlow?: string };
type LooseKit = Omit<StudyKit, "summary" | "learningPoints" | "quiz"> & {
  quiz: (Omit<StudyKit["quiz"][number], "topic"> & { topic?: string })[];
  summary?: Partial<Omit<Summary, "sections">> & { sections?: LooseSection[] };
  learningPoints?: (Omit<LearningPoint, "example"> & { example?: string })[];
};

/**
 * Brings a saved kit up to the current shape without validating it: older
 * kits lack learning points, worked examples and the TL;DR summary format
 * (their section paragraphs become bullets; overview and key points are kept).
 */
export function upgradeStoredKit(kit: LooseKit): StudyKit {
  const summary = kit.summary ?? {};
  return {
    ...kit,
    summary: {
      ...summary,
      tldr: typeof summary.tldr === "string" ? summary.tldr : "",
      sections: list(summary.sections).map((s) => ({
        heading: s.heading ?? "",
        bullets: Array.isArray(s.bullets) ? s.bullets : paragraphs(s.content ?? ""),
        processFlow: typeof s.processFlow === "string" ? s.processFlow : "",
      })),
      confusedTerms: list(summary.confusedTerms),
      memoryTricks: list(summary.memoryTricks),
      keyTerms: list(summary.keyTerms),
    },
    quiz: list(kit.quiz).map((q) => ({ ...q, topic: typeof q.topic === "string" ? q.topic : "" })),
    learningPoints: list(kit.learningPoints).map((lp) => ({
      ...lp,
      example: typeof lp.example === "string" ? lp.example : "",
    })),
  };
}

export type Flashcard = StudyKit["flashcards"][number];
export type QuizQuestion = StudyKit["quiz"][number];
export type LearningPoint = Omit<z.infer<typeof learningPointSchema>, "miniQuiz"> & {
  miniQuiz: (z.infer<typeof miniQuestionSchema> & Paged)[];
};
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

/**
 * What may be uploaded. Word and PowerPoint text joins as plain text when a kit also has photos or
 * scanned pages, which only Gemini can read; students can't add .txt files themselves.
 */
export const UPLOAD_MIME_TYPES = [...ACCEPTED_MIME_TYPES, "text/plain"] as const;

// Files go straight from the browser to the Gemini Files API, so these are
// Gemini's limits rather than this server's: PDFs are capped at 50 MB.
export const MAX_FILE_BYTES = 50 * 1024 * 1024;
export const MAX_TOTAL_BYTES = 100 * 1024 * 1024;
export const MAX_FILES = 10;


/** Longest text a student can paste. */
export const MAX_PASTE_CHARS = 15_000;
/** Longest text the API accepts (text extracted from PDF pages, Word documents and slides). */
export const MAX_TEXT_CHARS = 100_000;
/** The same limit for text sent as a file: up to 4 bytes a character. */
export const MAX_TEXT_FILE_BYTES = MAX_TEXT_CHARS * 4;
/** Most pages per kit when any have to be read as pictures: photos (one page each) and scanned PDFs. */
export const MAX_PAGES = 15;
/** Most pages per kit when every PDF has text the browser can read, which costs far less. */
export const MAX_TEXT_PAGES = 30;
