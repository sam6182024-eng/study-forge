"use client";

import { useSyncExternalStore } from "react";
import type { StudyKit } from "./schema";
import { localDay, schedule, type CardSchedule, type Rating } from "./srs";

/** Latest full-exam result. Retakes update missedIds and leave the score as-is. */
export type QuizResult = {
  takenAt: number;
  correct: number;
  total: number;
  missedIds: string[];
};

/** Latest mini-quiz result for one learning point. */
export type PointScore = {
  correct: number;
  total: number;
  attemptedAt: number;
};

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
const MAX_HISTORY = 30;

/* ---------------- generic localStorage-backed store ---------------- */

const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key === HISTORY_KEY || e.key === THEME_KEY) listener();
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

function readHistory(): SavedKit[] {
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
    // Kits saved before learning points existed have no learningPoints array.
    cachedHistory = Array.isArray(parsed)
      ? parsed.map((k) =>
          Array.isArray(k.kit?.learningPoints)
            ? k
            : { ...k, kit: { ...k.kit, learningPoints: [] } },
        )
      : EMPTY;
  } catch {
    cachedHistory = EMPTY;
  }
  return cachedHistory;
}

function writeHistory(next: SavedKit[]) {
  let list = next.slice(0, MAX_HISTORY);
  // If storage is full, drop the oldest kits until it fits.
  while (list.length > 0) {
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(list));
      break;
    } catch {
      list = list.slice(0, -1);
    }
  }
  if (list.length === 0) localStorage.removeItem(HISTORY_KEY);
  emit();
}

export function useHistory() {
  return useSyncExternalStore(subscribe, readHistory, () => EMPTY);
}

export function saveKit(kit: StudyKit, sourceNames: string[]): SavedKit {
  const entry: SavedKit = {
    id: crypto.randomUUID(),
    createdAt: Date.now(),
    sourceNames,
    kit,
    review: [],
  };
  writeHistory([entry, ...readHistory()]);
  return entry;
}

export function deleteKit(id: string) {
  writeHistory(readHistory().filter((k) => k.id !== id));
}

export function clearHistory() {
  writeHistory([]);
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

/** Saves the latest score for each learning point that was just practised. */
export function recordMastery(kitId: string, scores: Record<string, Omit<PointScore, "attemptedAt">>) {
  const now = Date.now();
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
  writeHistory(
    readHistory().map((k) =>
      k.id !== kitId
        ? k
        : { ...k, srs: { ...k.srs, [cardId]: schedule(k.srs?.[cardId], rating, today, now) } },
    ),
  );
}

export function recordQuizResult(
  kitId: string,
  result: Omit<QuizResult, "takenAt">,
) {
  writeHistory(
    readHistory().map((k) =>
      k.id !== kitId
        ? k
        : { ...k, quizResult: { ...result, takenAt: Date.now() } },
    ),
  );
}

/** Remove questions just answered correctly. Leaves the saved exam score unchanged. */
export function resolveMissed(
  kitId: string,
  attemptedIds: string[],
  stillMissedIds: string[],
) {
  const attempted = new Set(attemptedIds);
  const still = new Set(stillMissedIds);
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
