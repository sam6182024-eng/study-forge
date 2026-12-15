"use client";

import { useSyncExternalStore } from "react";
import type { Flashcard } from "./schema";

/**
 * Spaced repetition for flashcards (Leitner boxes).
 *
 * A card climbs one box when you know it (two on "Easy") and drops back to
 * box 1 when you don't. Each box waits longer before the card is due again.
 * Days are local calendar dates ("2026-12-03"), so a card due "tomorrow" is
 * due from midnight, not 24 hours after you last saw it.
 */

/** Days to wait after landing in box 1, 2, 3, 4, 5. */
export const BOX_INTERVALS = [1, 3, 7, 14, 30] as const;
export const MAX_BOX = BOX_INTERVALS.length;

export type CardSchedule = {
  /** 1..MAX_BOX */
  box: number;
  /** Local date the card is next due, e.g. "2026-12-03". */
  due: string;
  /** When it was last rated (ms). */
  reviewedAt: number;
};

export type Rating = "again" | "good" | "easy";

/** Local calendar date as YYYY-MM-DD (sorts and compares as a string). */
export function localDay(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function addDays(day: string, days: number) {
  const [y, m, d] = day.split("-").map(Number);
  return localDay(new Date(y, m - 1, d + days));
}

/** Whole days from one local date to another. */
export function daysBetween(from: string, to: string) {
  const [y1, m1, d1] = from.split("-").map(Number);
  const [y2, m2, d2] = to.split("-").map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86_400_000);
}

/** The box a rating moves a card to (an unseen card counts as box 0). */
export function nextBox(current: number, rating: Rating) {
  if (rating === "again") return 1;
  return Math.min(MAX_BOX, current + (rating === "easy" ? 2 : 1));
}

/** Days until the card is due again after this rating (0 = later today). */
export function intervalFor(current: number, rating: Rating) {
  return rating === "again" ? 0 : BOX_INTERVALS[nextBox(current, rating) - 1];
}

export function schedule(
  current: CardSchedule | undefined,
  rating: Rating,
  today: string,
  now: number,
): CardSchedule {
  const box = current?.box ?? 0;
  return {
    box: nextBox(box, rating),
    due: addDays(today, intervalFor(box, rating)),
    reviewedAt: now,
  };
}

/**
 * The last days before a test (the test day and the two before it). Every card studied
 * before then comes back once in them, however far off its own due date is.
 */
export const FINAL_REVIEW_DAYS = 3;

/** The first day of the final review before a test on `examDate`. */
export function finalReviewStart(examDate: string) {
  return addDays(examDate, -(FINAL_REVIEW_DAYS - 1));
}

/**
 * The day a studied card next needs review: its own due date, or the start of the final
 * review before an upcoming test, if it would otherwise skip those days. A test that has
 * passed changes nothing.
 */
export function effectiveDue(s: CardSchedule, today: string, examDate?: string) {
  if (!examDate || examDate < today) return s.due;
  const start = finalReviewStart(examDate);
  if (s.due <= start) return s.due;
  if (localDay(new Date(s.reviewedAt)) >= start) return s.due;
  return start;
}

/** New cards and cards due by today (counting a coming test, if any), in deck order. */
export function dueCards(
  cards: Flashcard[],
  srs: Record<string, CardSchedule> | undefined,
  today: string,
  examDate?: string,
) {
  if (!today) return [];
  return cards.filter((c) => {
    const s = srs?.[c.id];
    return !s || effectiveDue(s, today, examDate) <= today;
  });
}

/** Earliest upcoming due date among cards that aren't due yet, or null. */
export function nextDueDay(
  cards: Flashcard[],
  srs: Record<string, CardSchedule> | undefined,
  today: string,
  examDate?: string,
) {
  let next: string | null = null;
  for (const c of cards) {
    const s = srs?.[c.id];
    if (!s) continue;
    const due = effectiveDue(s, today, examDate);
    if (due > today && (!next || due < next)) next = due;
  }
  return next;
}

/** "later today", "tomorrow", "in 3 days" */
export function describeDays(days: number) {
  if (days <= 0) return "later today";
  if (days === 1) return "tomorrow";
  return `in ${days} days`;
}

/** Short form for the rating buttons, in words a student reads at a glance: "today", "tomorrow", "in 3 days". */
export function shortDays(days: number) {
  if (days <= 0) return "today";
  if (days === 1) return "tomorrow";
  return `in ${days} days`;
}

/* ---------------- today's date, kept current ---------------- */

let today = "";

function readToday() {
  if (!today) today = localDay();
  return today;
}

function subscribeToday(listener: () => void) {
  const check = () => {
    const now = localDay();
    if (now !== today) {
      today = now;
      listener();
    }
  };
  // Catch midnight while the tab is open, and days passing while it's hidden.
  const timer = window.setInterval(check, 60_000);
  document.addEventListener("visibilitychange", check);
  return () => {
    window.clearInterval(timer);
    document.removeEventListener("visibilitychange", check);
  };
}

/** Today's local date; "" during server rendering. */
export function useToday() {
  return useSyncExternalStore(subscribeToday, readToday, () => "");
}

/**
 * A card counts as mastered once it has climbed to box 2 or higher (two
 * "Good" ratings, or one "Easy") and isn't flagged in the review pile.
 */
export const MASTERED_BOX = 2;

export function isMastered(
  cardId: string,
  srs: Record<string, CardSchedule> | undefined,
  reviewPile: string[],
) {
  return (srs?.[cardId]?.box ?? 0) >= MASTERED_BOX && !reviewPile.includes(cardId);
}
