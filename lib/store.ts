"use client";

import { useSyncExternalStore } from "react";
import { cameBackStep, type StartRecord } from "./came-back";
import { SAMPLE_SOURCE } from "./sample-kit";
import { upgradeStoredKit, type StudyKit } from "./schema";
import { localDay, schedule, type CardSchedule, type Rating } from "./srs";
import { timingOf } from "./exam-timer";

/** Right answers out of questions asked, for one exam topic. */
export type TopicScore = { correct: number; total: number };

/** One full exam (retakes of missed questions don't count). */
export type ExamAttempt = {
  takenAt: number;
  correct: number;
  total: number;
  /** Summary section heading -> score in this exam. Missing in older kits. */
  topics?: Record<string, TopicScore>;
  /** The time limit in seconds, when the exam was timed. Missing for untimed exams and older kits. */
  timeLimit?: number;
  /** Seconds the timed exam took (at most timeLimit). Present only with timeLimit. */
  timeUsed?: number;
};

/** Latest full-exam result. Retakes update missedIds and leave the score as-is. */
export type QuizResult = ExamAttempt & {
  missedIds: string[];
  /** Every full exam, oldest first (at most MAX_EXAMS). Missing before exam history existed. */
  history?: ExamAttempt[];
};

const MAX_EXAMS = 20;

/** Every saved full exam for a kit, oldest first. */
export function examHistory(result: QuizResult | undefined): ExamAttempt[] {
  if (!result) return [];
  return result.history?.length ? result.history : [result];
}

/** Latest mini-quiz result for one learning point. */
export type PointScore = {
  correct: number;
  total: number;
  attemptedAt: number;
};

/** A question the student asked about the kit, and the answer. */
export type SavedAnswer = {
  id: string;
  question: string;
  /** What "Explain" was pressed on, shown above the question. */
  about?: string;
  /** The part of the kit sent with an "Explain" question, reused for a general follow-up. */
  focus?: string;
  /** Where the answer came from. Missing = "notes" (answers saved before general answers existed). */
  source?: "notes" | "general";
  answer: string;
  askedAt: number;
};

const MAX_ANSWERS = 30;

/** A test a kit is being studied for: a name ("Biology test") and a local date ("2027-01-15"). */
export type KitExam = { name: string; date: string };

/** The same test, whatever the name's case or spacing. */
export function examKey(exam: KitExam) {
  return `${exam.date}|${exam.name.trim().replace(/\s+/g, " ").toLowerCase()}`;
}

export type SavedKit = {
  id: string;
  createdAt: number;
  sourceNames: string[];
  kit: StudyKit;
  /** Flashcard ids the user flagged as "Needs Review". */
  review: string[];
  quizResult?: QuizResult;
  /** Learning point id (e.g. "LP-1") -> latest mini-quiz score. */
  mastery?: Record<string, PointScore>;
  /** Flashcard id -> spaced-repetition schedule. Missing = never studied (due now). */
  srs?: Record<string, CardSchedule>;
  /** Questions asked about this kit, oldest first. */
  answers?: SavedAnswer[];
  /** When the student cleared the questions (so sync doesn't bring them back). */
  answersClearedAt?: number;
  /** When anything in this saved kit last changed (ms). Missing on kits saved before sync. */
  updatedAt?: number;
  /** The test this kit is being studied for, if the student planned one. */
  exam?: KitExam;
  /** Its exam and mastery answers couldn't be double-checked when it was made (see lib/ai/verify.ts). */
  unchecked?: true;
};

export const MASTERY_THRESHOLD = 80;

export type MasteryStatus = "unattempted" | "review" | "mastered";

export function pointPercent(score: PointScore | undefined) {
  if (!score || score.total <= 0) return null;
  return Math.round((score.correct / score.total) * 100);
}

export function masteryStatus(score: PointScore | undefined): MasteryStatus {
  const pct = pointPercent(score);
  if (pct == null) return "unattempted";
  return pct >= MASTERY_THRESHOLD ? "mastered" : "review";
}

export function quizPercent(result: QuizResult | undefined) {
  if (!result || result.total <= 0) return null;
  return Math.round((result.correct / result.total) * 100);
}

const HISTORY_KEY = "studyforge:history";
const THEME_KEY = "studyforge:theme";
const ACTIVITY_KEY = "studyforge:activity";
/** The day this browser started using StudyForge, for the anonymous "came back" count (lib/came-back.ts). */
const STARTED_KEY = "studyforge:started";
/** Kits deleted on this device that an account still has to hear about: id -> when. */
const DELETED_KEY = "studyforge:deleted";
const MAX_DELETED = 200;
/**
 * The most kits this browser keeps, the same as an account holds (MAX_ACCOUNT_KITS). At the limit
 * a new kit is refused with a message (KitLimitError); old kits are never deleted to make room.
 */
export const MAX_HISTORY = 100;

/** Saving a kit would go past MAX_HISTORY. */
export class KitLimitError extends Error {
  override name = "KitLimitError";
  constructor() {
    super(
      `You have ${MAX_HISTORY} saved kits, the most StudyForge can keep. Delete a kit you no longer need in History, then try again.`,
    );
  }
}

/** The browser has no room left for StudyForge's data, so a change wasn't saved. */
export class StorageFullError extends Error {
  override name = "StorageFullError";
  constructor() {
    super("Your browser has no room left to save StudyForge's kits. Delete a few kits you no longer need in History, then try again.");
  }
}

const storageFullListeners = new Set<() => void>();

/** Calls `listener` whenever a change couldn't be saved because storage is full. */
export function onStorageFull(listener: () => void) {
  storageFullListeners.add(listener);
  return () => {
    storageFullListeners.delete(listener);
  };
}

/* ---------------- generic localStorage-backed store ---------------- */

const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key === HISTORY_KEY || e.key === THEME_KEY || e.key === ACTIVITY_KEY) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

/* ---------------- history ---------------- */

const EMPTY: SavedKit[] = [];
let cachedRaw: string | null = null;
let cachedHistory: SavedKit[] = EMPTY;

/** The saved kits right now (browser only). Components should use useHistory instead. */
export function readHistory(): SavedKit[] {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(HISTORY_KEY);
  } catch {
    return EMPTY;
  }
  if (raw === cachedRaw) return cachedHistory;
  cachedRaw = raw;
  try {
    const parsed = raw ? (JSON.parse(raw) as SavedKit[]) : EMPTY;
    // Older kits lack learning points, summary sections and worked examples.
    cachedHistory = Array.isArray(parsed)
      ? parsed.map((k) => ({ ...k, kit: upgradeStoredKit(k.kit) }))
      : EMPTY;
  } catch {
    cachedHistory = EMPTY;
  }
  return cachedHistory;
}

/**
 * Saves the kit list. Kits that are new or changed (a different object from what was read)
 * get updatedAt = now, which is how sync tells which copy is newer. Sync itself writes with
 * stamp: false, so merged kits keep their times.
 *
 * Returns false if the browser had no room: then nothing changes (no kit is ever dropped to make
 * room, which used to delete the oldest kits silently) and onStorageFull listeners hear about it.
 */
function writeHistory(next: SavedKit[], { stamp = true } = {}): boolean {
  if (stamp) {
    const before = new Set(readHistory());
    const now = Date.now();
    next = next.map((k) => (before.has(k) ? k : { ...k, updatedAt: now }));
  }
  try {
    if (next.length === 0) localStorage.removeItem(HISTORY_KEY);
    else localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
  } catch {
    storageFullListeners.forEach((l) => l());
    return false;
  }
  emit();
  return true;
}

export function useHistory() {
  return useSyncExternalStore(subscribe, readHistory, () => EMPTY);
}

/**
 * A kit already saved here with the same content as `kit` (a shared link opened a second time,
 * or the teacher's own kit): the same title and at least 80% of the same exam questions, so a
 * copy still counts after the student removes a few questions.
 */
export function savedCopyOf(history: SavedKit[], kit: StudyKit): SavedKit | undefined {
  const wanted = kit.quiz.map((q) => q.question);
  return history.find((saved) => {
    if (saved.kit.title !== kit.title) return false;
    const have = new Set(saved.kit.quiz.map((q) => q.question));
    return wanted.length === 0 || wanted.filter((q) => have.has(q)).length >= wanted.length * 0.8;
  });
}

/**
 * Adds a kit to this browser. Throws KitLimitError at MAX_HISTORY kits, or StorageFullError if
 * the browser has no room; nothing already saved is touched either way.
 */
export function saveKit(kit: StudyKit, sourceNames: string[], { unchecked = false } = {}): SavedKit {
  const history = readHistory();
  if (history.length >= MAX_HISTORY) throw new KitLimitError();
  const own = !sourceNames.includes(SAMPLE_SOURCE);
  const entry: SavedKit = {
    id: crypto.randomUUID(),
    createdAt: Date.now(),
    sourceNames,
    kit,
    review: [],
    ...(unchecked ? { unchecked: true as const } : {}),
  };
  if (!writeHistory([entry, ...history])) throw new StorageFullError();
  if (own) {
    noteUse();
    // Ask the browser not to clear StudyForge's storage when space runs low (best effort).
    requestPersistentStorage();
  }
  return entry;
}

let persistenceRequested = false;

/**
 * Asks once per visit for persistent storage, so the browser won't clear the kits to free space.
 * Chrome and Edge decide quietly; Firefox may ask the student. Never throws.
 */
function requestPersistentStorage() {
  if (persistenceRequested) return;
  persistenceRequested = true;
  try {
    void navigator.storage?.persist?.().catch(() => {});
  } catch {}
}

export function deleteKit(id: string) {
  rememberDeleted([id]);
  writeHistory(readHistory().filter((k) => k.id !== id));
}

export function clearHistory() {
  rememberDeleted(readHistory().map((k) => k.id));
  writeHistory([]);
}

/* ---------------- sync support (see lib/cloud-sync.ts) ---------------- */

function rememberDeleted(ids: string[]) {
  if (ids.length === 0) return;
  const now = Date.now();
  const next = { ...readDeleted() };
  for (const id of ids) next[id] = now;
  const trimmed = Object.entries(next).sort((a, b) => b[1] - a[1]).slice(0, MAX_DELETED);
  try {
    localStorage.setItem(DELETED_KEY, JSON.stringify(Object.fromEntries(trimmed)));
  } catch {}
}

/** Kits deleted on this device and not yet synced: id -> when. */
export function readDeleted(): Record<string, number> {
  try {
    const parsed = JSON.parse(localStorage.getItem(DELETED_KEY) ?? "{}") as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, number>) : {};
  } catch {
    return {};
  }
}

/** Forgets deletions the account now knows about. */
export function forgetDeleted(ids: string[]) {
  const next = { ...readDeleted() };
  for (const id of ids) delete next[id];
  try {
    if (Object.keys(next).length) localStorage.setItem(DELETED_KEY, JSON.stringify(next));
    else localStorage.removeItem(DELETED_KEY);
  } catch {}
}

/** Replaces the kit list with the result of a sync, newest first, keeping their change times. */
export function writeSyncedHistory(kits: SavedKit[]) {
  writeHistory([...kits].sort((a, b) => b.createdAt - a.createdAt), { stamp: false });
}

/** Removes every kit from this browser without telling the account (signing out). */
export function forgetLocalKits() {
  writeHistory([], { stamp: false });
  try {
    localStorage.removeItem(DELETED_KEY);
  } catch {}
}

export function toggleReview(kitId: string, cardId: string) {
  writeHistory(
    readHistory().map((k) =>
      k.id !== kitId
        ? k
        : {
            ...k,
            review: k.review.includes(cardId)
              ? k.review.filter((id) => id !== cardId)
              : [...k.review, cardId],
          },
    ),
  );
}

/**
 * Removes a flashcard the student reported as wrong or confusing, with its flag and schedule.
 * A kit keeps at least one card, so the last one stays. Returns whether it was removed.
 */
export function removeFlashcard(kitId: string, cardId: string): boolean {
  const saved = readHistory().find((k) => k.id === kitId);
  if (!saved || saved.kit.flashcards.length <= 1) return false;
  const srs = { ...saved.srs };
  delete srs[cardId];
  updateKit(kitId, {
    kit: { ...saved.kit, flashcards: saved.kit.flashcards.filter((c) => c.id !== cardId) },
    review: saved.review.filter((id) => id !== cardId),
    srs,
  });
  return true;
}

/**
 * Removes a quiz question the student reported, and drops it from the missed list.
 * A kit keeps at least one question, so the last one stays. Returns whether it was removed.
 */
export function removeQuestion(kitId: string, questionId: string): boolean {
  const saved = readHistory().find((k) => k.id === kitId);
  if (!saved || saved.kit.quiz.length <= 1) return false;
  updateKit(kitId, {
    kit: { ...saved.kit, quiz: saved.kit.quiz.filter((q) => q.id !== questionId) },
    quizResult: saved.quizResult && {
      ...saved.quizResult,
      missedIds: saved.quizResult.missedIds.filter((id) => id !== questionId),
    },
  });
  return true;
}

/**
 * Plans a test: `kitIds` get `next`, and kits that were in `previous` (when editing) but
 * weren't chosen again leave it.
 */
/**
 * Plans a test for the chosen kits (replacing `previous` when editing one). Returns false, with
 * nothing changed, if the browser wouldn't store it, so the planner never claims a plan it lost.
 */
export function saveExamPlan(previous: KitExam | null, next: KitExam, kitIds: string[]): boolean {
  const was = previous && examKey(previous);
  return writeHistory(
    readHistory().map((k) => {
      if (kitIds.includes(k.id)) {
        return k.exam && k.exam.name === next.name && k.exam.date === next.date ? k : { ...k, exam: next };
      }
      return was && k.exam && examKey(k.exam) === was ? withoutExam(k) : k;
    }),
  );
}

/** Removes a test from every kit planned for it. False if the browser wouldn't store the change. */
export function removeExamPlan(exam: KitExam): boolean {
  const key = examKey(exam);
  return writeHistory(readHistory().map((k) => (k.exam && examKey(k.exam) === key ? withoutExam(k) : k)));
}

function withoutExam(kit: SavedKit): SavedKit {
  const rest = { ...kit };
  delete rest.exam;
  return rest;
}

function updateKit(kitId: string, changes: Partial<SavedKit>) {
  writeHistory(readHistory().map((k) => (k.id === kitId ? { ...k, ...changes } : k)));
}

/** Saves the latest score for each learning point that was just practised. */
export function recordMastery(kitId: string, scores: Record<string, Omit<PointScore, "attemptedAt">>) {
  const now = Date.now();
  markStudied();
  writeHistory(
    readHistory().map((k) => {
      if (k.id !== kitId) return k;
      const mastery = { ...k.mastery };
      for (const [pointId, s] of Object.entries(scores)) {
        mastery[pointId] = { ...s, attemptedAt: now };
      }
      return { ...k, mastery };
    }),
  );
}

/** Reschedules one flashcard after the student rates how well they knew it. */
export function recordCardReview(kitId: string, cardId: string, rating: Rating) {
  const now = Date.now();
  const today = localDay(new Date(now));
  markStudied();
  writeHistory(
    readHistory().map((k) =>
      k.id !== kitId
        ? k
        : { ...k, srs: { ...k.srs, [cardId]: schedule(k.srs?.[cardId], rating, today, now) } },
    ),
  );
}

/** Saves a full exam: the latest result, plus its score in the exam history. */
export function recordQuizResult(
  kitId: string,
  result: Omit<QuizResult, "takenAt" | "history">,
) {
  recordQuizResults([{ kitId, result }]);
}

/** Saves an exam taken across several kits (a mock exam): each kit gets its own part. */
export function recordQuizResults(parts: { kitId: string; result: Omit<QuizResult, "takenAt" | "history"> }[]) {
  const now = Date.now();
  const byKit = new Map(parts.map((p) => [p.kitId, p.result]));
  markStudied();
  writeHistory(
    readHistory().map((k) => {
      const result = byKit.get(k.id);
      if (!result) return k;
      const attempt: ExamAttempt = {
        takenAt: now,
        correct: result.correct,
        total: result.total,
        topics: result.topics,
        ...timingOf(result),
      };
      const history = [...examHistory(k.quizResult), attempt].slice(-MAX_EXAMS);
      return { ...k, quizResult: { ...result, takenAt: attempt.takenAt, history } };
    }),
  );
}

/** Saves an answered question with the kit (keeping the latest MAX_ANSWERS). */
export function recordAnswer(kitId: string, entry: SavedAnswer) {
  writeHistory(
    readHistory().map((k) =>
      k.id !== kitId ? k : { ...k, answers: [...(k.answers ?? []), entry].slice(-MAX_ANSWERS) },
    ),
  );
}

export function clearAnswers(kitId: string) {
  const now = Date.now();
  writeHistory(readHistory().map((k) => (k.id !== kitId ? k : { ...k, answers: [], answersClearedAt: now })));
}

/** Remove questions just answered correctly. Leaves the saved exam score unchanged. */
export function resolveMissed(
  kitId: string,
  attemptedIds: string[],
  stillMissedIds: string[],
) {
  const attempted = new Set(attemptedIds);
  const still = new Set(stillMissedIds);
  markStudied();
  writeHistory(
    readHistory().map((k) => {
      if (k.id !== kitId || !k.quizResult) return k;
      const missedIds = k.quizResult.missedIds.filter(
        (id) => !attempted.has(id) || still.has(id),
      );
      return { ...k, quizResult: { ...k.quizResult, missedIds } };
    }),
  );
}

/* ---------------- study days (for the streak) ---------------- */

const MAX_DAYS = 400;
let cachedActivityRaw: string | null | undefined;
let cachedActivity: string[] = [];

function readActivity(): string[] {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(ACTIVITY_KEY);
  } catch {
    return cachedActivity;
  }
  if (raw === cachedActivityRaw) return cachedActivity;
  cachedActivityRaw = raw;
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    cachedActivity = Array.isArray(parsed) ? parsed.filter((d): d is string => typeof d === "string") : [];
  } catch {
    cachedActivity = [];
  }
  return cachedActivity;
}

/** Records today as a study day (rating a card, finishing an exam or a mini-quiz). */
function markStudied() {
  noteUse();
  const today = localDay();
  const days = readActivity();
  if (days[days.length - 1] === today) return;
  try {
    localStorage.setItem(ACTIVITY_KEY, JSON.stringify([...days, today].slice(-MAX_DAYS)));
  } catch {
    // Storage full: the streak just won't update.
  }
  emit();
}

/**
 * Counts a real use of StudyForge (studying, or making or saving a kit) towards the anonymous
 * "did students come back?" number: at most two requests per browser, ever. Never throws.
 */
function noteUse() {
  try {
    const raw = localStorage.getItem(STARTED_KEY);
    const record = raw ? (JSON.parse(raw) as StartRecord) : null;
    if (record?.done) return;
    const now = new Date();
    const today = { local: localDay(now), utc: now.toISOString().slice(0, 10) };
    const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const usedBefore =
      !record &&
      (readActivity().some((d) => d < today.local) ||
        readHistory().some((k) => k.createdAt < midnight && !k.sourceNames.includes(SAMPLE_SOURCE)));
    const step = cameBackStep(record, today, usedBefore);
    if (step.next !== record) localStorage.setItem(STARTED_KEY, JSON.stringify(step.next));
    if (step.send) {
      void fetch("/api/came-back", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(step.send),
        keepalive: true,
      }).catch(() => {});
    }
  } catch {
    // Storage blocked or a bad record: this browser just isn't counted.
  }
}

const NO_DAYS: string[] = [];

/** Local dates (YYYY-MM-DD, oldest first) the student studied on. */
export function useStudyDays() {
  return useSyncExternalStore(subscribe, readActivity, () => NO_DAYS);
}

/* ---------------- theme ---------------- */

export type Theme = "light" | "dark";

function readTheme(): Theme {
  return document.documentElement.classList.contains("dark") ? "dark" : "light";
}

export function useTheme() {
  return useSyncExternalStore<Theme>(subscribe, readTheme, () => "light");
}

export function setTheme(theme: Theme) {
  document.documentElement.classList.toggle("dark", theme === "dark");
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {}
  emit();
}
