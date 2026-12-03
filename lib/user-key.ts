"use client";

import { useSyncExternalStore } from "react";

/**
 * A user's own Gemini key, offered after repeated rate limits on the shared key.
 * Kept in sessionStorage only, so it is gone when the tab closes.
 */
const KEY = "studyforge:user-gemini-key";
const listeners = new Set<() => void>();

export function getUserKey(): string | null {
  try {
    return sessionStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function setUserKey(value: string | null) {
  try {
    if (value) sessionStorage.setItem(KEY, value);
    else sessionStorage.removeItem(KEY);
  } catch {}
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** True when a user key is set (the key itself is never needed for rendering). */
export function useHasUserKey() {
  return useSyncExternalStore(subscribe, () => getUserKey() !== null, () => false);
}
