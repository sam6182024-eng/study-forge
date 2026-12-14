"use client";

import { SAMPLE_SOURCE } from "./sample-kit";
import { readHistory } from "./store";

/**
 * When to suggest signing in: at a moment the perks make sense (after finishing a test or a
 * mastery check on one of the student's own kits, the second saved kit, or turning on reminders),
 * never on a first visit or mid-study. Kits without an account live only in this browser, which
 * can lose them (cleared data, a shared school computer, Safari clearing unvisited sites), so a
 * dismissed suggestion comes back once, two weeks later; after a second "Not now" it stays away.
 */

export type PromptReason = "studied" | "second-kit" | "reminders";

const DISMISSED_KEY = "studyforge:sign-in-prompt";
const MAX_DISMISSALS = 2;
const ASK_AGAIN_AFTER_MS = 14 * 24 * 60 * 60 * 1000;
const listeners = new Set<(reason: PromptReason) => void>();

/** "count:when". Older browsers stored just "when", from the time a dismissal was final. */
function readDismissals(): { count: number; at: number } | null {
  const raw = localStorage.getItem(DISMISSED_KEY);
  if (raw === null) return null;
  const [a, b] = raw.split(":");
  return b === undefined ? { count: MAX_DISMISSALS, at: Number(a) } : { count: Number(a), at: Number(b) };
}

export function promptDismissed(now = Date.now()) {
  try {
    const d = readDismissals();
    if (!d) return false;
    return d.count >= MAX_DISMISSALS || !(now - d.at >= ASK_AGAIN_AFTER_MS);
  } catch {
    return true;
  }
}

export function dismissPrompt() {
  try {
    const count = (readDismissals()?.count ?? 0) + 1;
    localStorage.setItem(DISMISSED_KEY, `${count}:${Date.now()}`);
  } catch {}
}

/** Asks the sign-in prompt to show (it decides whether it should). */
export function requestSignInPrompt(reason: PromptReason) {
  listeners.forEach((l) => l(reason));
}

/** A test or mastery check on these kits just finished: worth suggesting a backup, unless it was the sample kit. */
export function noteStudied(kitIds: Iterable<string>) {
  const ids = new Set(kitIds);
  const own = readHistory().some((k) => ids.has(k.id) && !k.sourceNames.includes(SAMPLE_SOURCE));
  if (own) requestSignInPrompt("studied");
}

export function onSignInPrompt(listener: (reason: PromptReason) => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** iPhone or iPad Safari in a tab (not added to the Home Screen), where unvisited sites' data is cleared after 7 days. */
export function safariMayClearData() {
  if (typeof navigator === "undefined") return false;
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const standalone =
    (navigator as Navigator & { standalone?: boolean }).standalone === true ||
    window.matchMedia?.("(display-mode: standalone)").matches;
  return ios && !standalone;
}
