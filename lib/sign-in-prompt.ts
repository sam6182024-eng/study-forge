"use client";

/**
 * When to suggest signing in: once, at a moment the perks make sense (the second saved kit, or
 * turning on reminders), never on a first visit or mid-study. Dismissing it is permanent.
 */

export type PromptReason = "second-kit" | "reminders";

const DISMISSED_KEY = "studyforge:sign-in-prompt";
const listeners = new Set<(reason: PromptReason) => void>();

export function promptDismissed() {
  try {
    return localStorage.getItem(DISMISSED_KEY) !== null;
  } catch {
    return true;
  }
}

export function dismissPrompt() {
  try {
    localStorage.setItem(DISMISSED_KEY, String(Date.now()));
  } catch {}
}

/** Asks the sign-in prompt to show (it decides whether it should). */
export function requestSignInPrompt(reason: PromptReason) {
  listeners.forEach((l) => l(reason));
}

export function onSignInPrompt(listener: (reason: PromptReason) => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
