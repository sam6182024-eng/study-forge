/**
 * Merging two copies of the same saved kit, from two devices (pure: used by the browser and the
 * server). The newer copy (by updatedAt) wins for the kit itself and flags, but study progress
 * is combined so studying on the phone and on the laptop both count:
 *   - each flashcard keeps its most recent review
 *   - each learning point keeps its most recent mini-quiz
 *   - exams from both devices stay in the exam history
 *   - questions asked on either device are kept (unless cleared later)
 */
import type { ExamAttempt, QuizResult, SavedAnswer, SavedKit } from "./store";
import { timingOf } from "./exam-timer";

const MAX_EXAMS = 20;
const MAX_ANSWERS = 30;

/** When the kit last changed (older kits saved before sync have no updatedAt). */
export function changedAt(kit: Pick<SavedKit, "createdAt" | "updatedAt">) {
  return kit.updatedAt ?? kit.createdAt;
}

function mergeExams(newer: QuizResult | undefined, older: QuizResult | undefined): QuizResult | undefined {
  if (!newer || !older) return newer ?? older;
  const attempts = new Map<number, ExamAttempt>();
  for (const r of [older, newer]) {
    for (const a of r.history?.length ? r.history : [r]) {
      attempts.set(a.takenAt, { takenAt: a.takenAt, correct: a.correct, total: a.total, topics: a.topics, ...timingOf(a) });
    }
  }
  const history = [...attempts.values()].sort((a, b) => a.takenAt - b.takenAt).slice(-MAX_EXAMS);
  // The latest exam's result (and which questions are still missed) comes from the copy that
  // has it; on a tie, from the newer copy, where missed questions may have been retaken.
  const latest = older.takenAt > newer.takenAt ? older : newer;
  return { ...latest, history };
}

function mergeAnswers(a: SavedKit, b: SavedKit): SavedAnswer[] | undefined {
  if (!a.answers && !b.answers) return undefined;
  const clearedAt = Math.max(a.answersClearedAt ?? 0, b.answersClearedAt ?? 0);
  const byId = new Map<string, SavedAnswer>();
  for (const answer of [...(a.answers ?? []), ...(b.answers ?? [])]) {
    if (answer.askedAt > clearedAt) byId.set(answer.id, answer);
  }
  return [...byId.values()].sort((x, y) => x.askedAt - y.askedAt).slice(-MAX_ANSWERS);
}

export function mergeKit(a: SavedKit, b: SavedKit): SavedKit {
  const [newer, older] = changedAt(a) >= changedAt(b) ? [a, b] : [b, a];
  const cardIds = new Set(newer.kit.flashcards.map((c) => c.id));

  let srs: SavedKit["srs"];
  if (newer.srs || older.srs) {
    srs = {};
    for (const source of [older.srs, newer.srs]) {
      for (const [id, s] of Object.entries(source ?? {})) {
        if (!cardIds.has(id)) continue;
        const current = srs[id];
        if (!current || s.reviewedAt >= current.reviewedAt) srs[id] = s;
      }
    }
  }

  let mastery: SavedKit["mastery"];
  if (newer.mastery || older.mastery) {
    mastery = {};
    for (const source of [older.mastery, newer.mastery]) {
      for (const [id, s] of Object.entries(source ?? {})) {
        const current = mastery[id];
        if (!current || s.attemptedAt >= current.attemptedAt) mastery[id] = s;
      }
    }
  }

  const merged: SavedKit = {
    ...newer,
    updatedAt: changedAt(newer),
    srs,
    mastery,
    quizResult: mergeExams(newer.quizResult, older.quizResult),
    answers: mergeAnswers(newer, older),
  };
  const clearedAt = Math.max(newer.answersClearedAt ?? 0, older.answersClearedAt ?? 0);
  if (clearedAt) merged.answersClearedAt = clearedAt;
  // Keep the shape tidy: no explicit undefined fields.
  for (const key of ["srs", "mastery", "quizResult", "answers"] as const) {
    if (merged[key] === undefined) delete merged[key];
  }
  return merged;
}

/** Same content? (Key order aside, which JSON round-trips keep.) */
export function sameKit(a: SavedKit, b: SavedKit) {
  return JSON.stringify(a) === JSON.stringify(b);
}
