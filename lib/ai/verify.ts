/**
 * A second opinion on every multiple-choice answer, before the kit reaches the student.
 *
 * The model that writes a kit sometimes marks the wrong option as correct (for example
 * "adding components in series leaves the current the same", from notes that say "the current
 * is the same everywhere"). A student who answers correctly is then told they're wrong. So a
 * second model, a different one where possible, answers every exam and mastery question from
 * the same notes without seeing the intended answers, and questions the two disagree on are
 * dropped. Questions the checker finds ambiguous (no right option, or more than one) go too.
 *
 * The check never blocks a kit: if it fails, times out or looks unreliable, the kit is kept
 * as it was. Flashcards are free text, so they aren't checked here.
 */
import { generateText, Output, type FilePart, type LanguageModel, type TextPart } from "ai";
import { z } from "zod";
import type { StudyKit } from "@/lib/schema";

const LETTERS = "ABCDEF";

/** The exam must keep at least this many questions (as when a kit is made). */
export const MIN_CHECKED_QUIZ = 5;
/** Disagreeing on more than this share of questions means the checker, not the kit, is off. */
const MAX_DROP_SHARE = 0.34;
/** The check gets this long; a slow checker shouldn't hold the kit back much. */
const CHECK_TIMEOUT_MS = 40_000;

export type CheckItem = { key: string; question: string; options: string[]; correctIndex: number };

/** Every multiple-choice question in the kit, with a key that finds it again. */
export function checkItems(kit: StudyKit): CheckItem[] {
  return [
    ...kit.quiz.map((q) => ({ key: `q:${q.id}`, question: q.question, options: q.options, correctIndex: q.correctIndex })),
    ...kit.learningPoints.flatMap((lp) =>
      lp.miniQuiz.map((q, i) => ({
        key: `m:${lp.id}:${i}`,
        question: q.question,
        options: q.options,
        correctIndex: q.correctIndex,
      })),
    ),
  ];
}

/** The checker's answer to one question: an option index, or null for "no single right option". */
export type Verdict = { key: string; answer: number | null };

export type CheckResult = {
  kit: StudyKit;
  /** False when no model could check the kit (busy, failed or too slow): it comes back as written. */
  checked: boolean;
  /** Keys of the questions removed. */
  dropped: string[];
  /** Why nothing was removed even though the checker disagreed, if that happened. */
  kept?: "too-many-disagreements";
};

/**
 * Removes the questions the checker disagrees with, within limits:
 * - if it disagrees on more than a third of them, it's the unreliable one, so nothing goes;
 * - the exam keeps at least MIN_CHECKED_QUIZ questions;
 * - a mastery point keeps at least one question (a point without any can't be practised).
 * Questions the checker didn't answer are kept.
 */
export function applyVerdicts(kit: StudyKit, verdicts: Verdict[]): CheckResult {
  const items = checkItems(kit);
  const byKey = new Map(verdicts.map((v) => [v.key, v.answer]));
  const flagged = new Set(
    items.filter((item) => byKey.has(item.key) && byKey.get(item.key) !== item.correctIndex).map((item) => item.key),
  );
  if (flagged.size === 0) return { kit, checked: true, dropped: [] };
  if (flagged.size > items.length * MAX_DROP_SHARE) {
    return { kit, checked: true, dropped: [], kept: "too-many-disagreements" };
  }

  const dropped: string[] = [];
  const quizFlagged = kit.quiz.filter((q) => flagged.has(`q:${q.id}`));
  const quizDroppable = Math.max(0, kit.quiz.length - MIN_CHECKED_QUIZ);
  const quizDrop = new Set(quizFlagged.slice(0, quizDroppable).map((q) => q.id));
  const quiz = kit.quiz.filter((q) => !quizDrop.has(q.id));
  dropped.push(...[...quizDrop].map((id) => `q:${id}`));

  const learningPoints = kit.learningPoints.map((lp) => {
    const keep = lp.miniQuiz.filter((_, i) => !flagged.has(`m:${lp.id}:${i}`));
    if (keep.length === 0 || keep.length === lp.miniQuiz.length) return lp;
    for (let i = 0; i < lp.miniQuiz.length; i++) {
      if (flagged.has(`m:${lp.id}:${i}`)) dropped.push(`m:${lp.id}:${i}`);
    }
    return { ...lp, miniQuiz: keep };
  });

  return { kit: { ...kit, quiz, learningPoints }, checked: true, dropped };
}

// Reasoning comes before the answer: a model that writes its working first answers more accurately.
const answersSchema = z.object({
  answers: z.array(
    z.object({
      number: z.number().int().describe("The question's number."),
      reasoning: z.string().describe("One short sentence working out the answer from the notes."),
      answer: z
        .string()
        .describe('The letter of the one correct option (A, B, C...), or "none" if no option, or more than one, is correct.'),
    }),
  ),
});

const INSTRUCTIONS = `You check multiple-choice questions written from a student's notes, before the student sees them.
Answer every question yourself, as an expert teacher of the subject would, from correct knowledge of
the subject. The notes show what was taught, but they are brief: never stretch a sentence in them
beyond what it literally says. When a question asks about a change (adding, removing, increasing or
decreasing something), work out the effect of that change rather than repeating what the notes say
stays the same at one moment.
For each question, first write one short sentence of reasoning, then give the letter of the one
correct option. Answer "none" only if no option is correct, more than one option is correct, or the
question is too ambiguous to have a single answer. Answer every question, by its number.`;

/** Numbered 1, 2, 3...: models copy plain numbers reliably (they rewrote "q:q1" as "q1"). */
function questionList(items: CheckItem[]) {
  return items
    .map((item, n) => [`${n + 1}. ${item.question}`, ...item.options.map((o, i) => `${LETTERS[i]}. ${o}`)].join("\n"))
    .join("\n\n");
}

/** "B", "B.", "Option B" or "B. Oxygen" → 1; "none" or anything unreadable → null. */
export function letterIndex(answer: string, optionCount: number): number | null {
  const text = answer.trim();
  if (/^none\b/i.test(text)) return null;
  const letter = /^([A-F])\b/i.exec(text)?.[1] ?? /\b([A-F])\b/.exec(text)?.[1];
  const index = letter ? LETTERS.indexOf(letter.toUpperCase()) : -1;
  return index >= 0 && index < optionCount ? index : null;
}

/**
 * Asks the first of `models` that responds to answer the kit's questions from `source` (the
 * notes: text, or the uploaded files) and drops the ones it disagrees with. A model that's busy or
 * fails hands over to the next, within one overall time limit. Never throws: on any failure the
 * kit comes back unchanged.
 */
export async function checkKit(
  kit: StudyKit,
  { models, source, signal }: { models: LanguageModel[]; source: (TextPart | FilePart)[]; signal?: AbortSignal },
): Promise<CheckResult> {
  const items = checkItems(kit);
  if (items.length === 0) return { kit, checked: true, dropped: [] };
  const started = Date.now();
  const timeout = AbortSignal.timeout(CHECK_TIMEOUT_MS);
  const abortSignal = signal ? AbortSignal.any([signal, timeout]) : timeout;
  for (const model of models) {
    const result = await checkWith(model, kit, items, source, abortSignal, started);
    if (result) return result;
    if (abortSignal.aborted) break;
  }
  return { kit, checked: false, dropped: [] };
}

/** One model's check, or null if it failed (logged). */
async function checkWith(
  model: LanguageModel,
  kit: StudyKit,
  items: CheckItem[],
  source: (TextPart | FilePart)[],
  abortSignal: AbortSignal,
  started: number,
): Promise<CheckResult | null> {
  const name = typeof model === "string" ? model : model.modelId;
  try {
    const { output } = await generateText({
      model,
      output: Output.object({ schema: answersSchema, name: "Answers" }),
      instructions: INSTRUCTIONS,
      // "high": at "low" the checker repeated the kit's mistakes; at "high" it caught them (about 9s).
      reasoning: "high",
      maxRetries: 0,
      abortSignal,
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: "The student's notes:" },
            ...source,
            { type: "text", text: `The questions (${items.length}):\n\n${questionList(items)}` },
          ],
        },
      ],
    });
    const verdicts: Verdict[] = output.answers
      .filter((a) => Number.isInteger(a.number) && a.number >= 1 && a.number <= items.length)
      .map((a) => {
        const item = items[a.number - 1];
        return { key: item.key, answer: letterIndex(a.answer, item.options.length) };
      });
    const result = applyVerdicts(kit, verdicts);
    console.info(
      `[check] ${name}: ${verdicts.length}/${items.length} answered in ${((Date.now() - started) / 1000).toFixed(1)}s,` +
        ` dropped ${result.dropped.length}${result.kept ? ` (kept all: ${result.kept})` : ""}`,
    );
    return result;
  } catch (error) {
    // Message only: request details can include the notes.
    console.warn(`[check] ${name} failed:`, error instanceof Error ? `${error.name}: ${error.message}` : error);
    return null;
  }
}
