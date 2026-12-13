/**
 * Mock exams: one practice exam drawn from every kit a test covers. Questions keep track of
 * the kit they came from, so the result is saved with each kit (its score history, weak topics
 * and missed questions in Review) just as if that part had been taken on its own.
 */
import type { QuizQuestion } from "./schema";
import type { QuizResult, SavedKit } from "./store";
import { topicScores } from "./insights";

/** A question in a mock exam, with an id unique across kits. */
export type MockQuestion = QuizQuestion & {
  kitId: string;
  /** The question's id in its own kit. */
  sourceId: string;
  kitTitle: string;
};

/** Joins a kit id and a question id. Generated question ids ("q1") never contain it. */
const SEPARATOR = "~";

/** Mock exam lengths on offer (fewer if the kits don't have that many questions). */
export const MOCK_SIZES = [10, 20, 30] as const;

/** Every question of the kits, each with an id unique across them. */
export function mockQuestions(kits: SavedKit[]): MockQuestion[] {
  return kits.flatMap((saved) =>
    saved.kit.quiz.map((q) => ({
      ...q,
      id: `${saved.id}${SEPARATOR}${q.id}`,
      kitId: saved.id,
      sourceId: q.id,
      kitTitle: saved.kit.title,
    })),
  );
}

/** Fisher-Yates, so every order is equally likely. */
function shuffle<T>(items: T[], random: () => number) {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * `count` questions spread as evenly as possible over the kits (taking turns, so a big kit
 * can't crowd out a small one), then mixed together.
 */
export function pickBalanced(questions: MockQuestion[], count: number, random = Math.random): MockQuestion[] {
  const byKit = new Map<string, MockQuestion[]>();
  for (const q of questions) byKit.set(q.kitId, [...(byKit.get(q.kitId) ?? []), q]);
  const queues = shuffle([...byKit.values()], random).map((list) => shuffle(list, random));
  const picked: MockQuestion[] = [];
  while (picked.length < count && queues.some((q) => q.length > 0)) {
    for (const queue of queues) {
      const next = queue.shift();
      if (next && picked.length < count) picked.push(next);
    }
  }
  return shuffle(picked, random);
}

export type KitResult = { kitId: string; result: Omit<QuizResult, "takenAt" | "history"> };

/** The mock exam's result, split into one result per kit, in each kit's own question ids. */
export function resultsByKit(final: MockQuestion[], answers: Record<string, number>): KitResult[] {
  const byKit = new Map<string, MockQuestion[]>();
  for (const q of final) byKit.set(q.kitId, [...(byKit.get(q.kitId) ?? []), q]);
  return [...byKit].map(([kitId, questions]) => {
    const own = questions.map((q) => ({ ...q, id: q.sourceId }));
    const ownAnswers: Record<string, number> = {};
    for (const q of questions) if (answers[q.id] !== undefined) ownAnswers[q.sourceId] = answers[q.id];
    const missedIds = own.filter((q) => ownAnswers[q.id] !== q.correctIndex).map((q) => q.id);
    return {
      kitId,
      result: {
        correct: own.length - missedIds.length,
        total: own.length,
        missedIds,
        topics: topicScores(own, ownAnswers),
      },
    };
  });
}

/** A mock question id split into its kit and its id in that kit, or null if it isn't one. */
export function splitMockId(id: string): { kitId: string; questionId: string } | null {
  const at = id.lastIndexOf(SEPARATOR);
  return at > 0 ? { kitId: id.slice(0, at), questionId: id.slice(at + 1) } : null;
}
