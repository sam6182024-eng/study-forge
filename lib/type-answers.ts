"use client";

import { useSyncExternalStore } from "react";

/** Whether the student types an answer before seeing the back of a flashcard. Off until they turn it on; kept in this browser. */
const KEY = "studyforge:type-answers";

const listeners = new Set<() => void>();
/** The choice for this visit, so it still works when storage is blocked. */
let current: boolean | null = null;

function read() {
  if (current === null) {
    try {
      current = localStorage.getItem(KEY) === "1";
    } catch {
      current = false;
    }
  }
  return current;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useTypeAnswers() {
  return useSyncExternalStore(subscribe, read, () => false);
}

export function setTypeAnswers(on: boolean) {
  current = on;
  try {
    if (on) localStorage.setItem(KEY, "1");
    else localStorage.removeItem(KEY);
  } catch {}
  listeners.forEach((l) => l());
}
