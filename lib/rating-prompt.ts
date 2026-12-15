"use client";

import type { RatingActivity } from "./feedback-events";
import { SAMPLE_SOURCE } from "./sample-kit";
import { readHistory } from "./store";

/**
 * When to ask "How helpful was StudyForge for your studying?": only after a real study session
 * (the student has a kit of their own, then reviewed 5 flashcards or finished a practice exam), at
 * a pause (exam results, the end of a card session, opening StudyForge), never during a card
 * session, exam or mastery quiz, and not in the same visit as the sign-in note. "Maybe later" or
 * closing it waits 14 days, sending a rating 30; after that it needs a new study session again.
 * Everything is kept in this browser; a rating that couldn't be sent is kept here and sent later.
 */

const KEY = "studyforge:rating-prompt";
const DAY_MS = 24 * 60 * 60 * 1000;
export const CARDS_FOR_PROMPT = 5;
export const LATER_DAYS = 14;
export const SENT_DAYS = 30;
/** Shown but not answered (the tab closed, the page reloaded): not again for a day. */
const SHOWN_DAYS = 1;

export type PendingRating = { rating: number; comment?: string; activity: RatingActivity };

export type RatingPromptState = {
  /** Flashcards reviewed and exams finished since the last time it was answered. */
  cards: number;
  exams: number;
  /** The last of the two the student did, sent with the rating. */
  activity: RatingActivity | null;
  /** Not shown before this time (ms). */
  nextAt: number;
  /** A rating that couldn't be sent yet. */
  pending: PendingRating | null;
};

const EMPTY: RatingPromptState = { cards: 0, exams: 0, activity: null, nextAt: 0, pending: null };

export function readRatingState(): RatingPromptState {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...EMPTY };
    const s = JSON.parse(raw) as Partial<RatingPromptState>;
    const num = (n: unknown) => (typeof n === "number" && Number.isFinite(n) && n >= 0 ? n : 0);
    return {
      cards: num(s.cards),
      exams: num(s.exams),
      activity: s.activity === "flashcards" || s.activity === "exam" ? s.activity : null,
      nextAt: num(s.nextAt),
      pending: s.pending && typeof s.pending.rating === "number" ? s.pending : null,
    };
  } catch {
    return { ...EMPTY };
  }
}

function writeRatingState(state: RatingPromptState) {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {}
}

function update(change: (s: RatingPromptState) => Partial<RatingPromptState>) {
  const state = readRatingState();
  writeRatingState({ ...state, ...change(state) });
}

/** The student has made a kit (or brought one back from a backup): the sample and classmates' shared kits don't count. */
export function hasOwnKit() {
  try {
    return readHistory().some((k) => !k.sourceNames.includes(SAMPLE_SOURCE) && !k.sourceNames.includes("Shared kit"));
  } catch {
    return false;
  }
}

/** Whether a study session has happened that's worth asking about, and the wait is over. */
export function ratingDue(state: RatingPromptState, ownKit: boolean, now = Date.now()) {
  return ownKit && (state.cards >= CARDS_FOR_PROMPT || state.exams >= 1) && now >= state.nextAt;
}

/**
 * Counts a reviewed flashcard or a finished exam, on any kit but the sample, once the student has
 * a kit of their own (studying before making one doesn't count toward the first ask).
 */
export function noteRatingActivity(activity: RatingActivity, kitSourceNames: string[]) {
  if (kitSourceNames.includes(SAMPLE_SOURCE) || !hasOwnKit()) return;
  update((s) =>
    activity === "exam" ? { exams: s.exams + 1, activity } : { cards: s.cards + 1, activity },
  );
}

const reset = { cards: 0, exams: 0, activity: null } as const;

export function markRatingShown(now = Date.now()) {
  update(() => ({ nextAt: now + SHOWN_DAYS * DAY_MS }));
}

/** "Maybe later", the close button, Escape or a tap outside. */
export function markRatingLater(now = Date.now()) {
  update(() => ({ ...reset, nextAt: now + LATER_DAYS * DAY_MS }));
}

/** Sent, or kept to send later (`pending`): either way the student has answered. */
export function markRatingSent(pending: PendingRating | null = null, now = Date.now()) {
  update(() => ({ ...reset, nextAt: now + SENT_DAYS * DAY_MS, pending }));
}

export function clearPendingRating() {
  update(() => ({ pending: null }));
}

/** Puts back a kept rating whose retry failed again, without touching the wait. */
export function keepPendingRating(pending: PendingRating) {
  update(() => ({ pending }));
}

/* ---------------- when it may appear ---------------- */

let studying = 0;
let otherPromptShown = false;
const listeners = new Set<() => void>();

/** A card session, exam or mastery quiz started (true) or ended (false): never ask in between. */
export function setStudying(active: boolean) {
  studying = Math.max(0, studying + (active ? 1 : -1));
}

export function isStudying() {
  return studying > 0;
}

/** Another prompt (the sign-in note) showed in this visit: one ask per visit is enough. */
export function markOtherPromptShown() {
  otherPromptShown = true;
}

export function otherPromptWasShown() {
  return otherPromptShown;
}

/** A pause in studying: the popup checks, after `delayMs`, whether it should show. */
export function requestRatingPrompt(delayMs = 0) {
  setTimeout(() => listeners.forEach((l) => l()), delayMs);
}

export function onRatingPrompt(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
