"use client";

import { useSyncExternalStore } from "react";
import type { StudyKit } from "./schema";

/** Latest full-exam result. Retakes update missedIds and leave the score as-is. */
export type QuizResult = {
  takenAt: number;
  correct: number;
  total: number;
  missedIds: string[];
};

export type SavedKit = {
  id: string;
  createdAt: number;
  sourceNames: string[];
  kit: StudyKit;
  /** Flashcard ids the user flagged as "Needs Review". */
  review: string[];
  quizResult?: QuizResult;
};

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
    cachedHistory = Array.isArray(parsed) ? parsed : EMPTY;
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
