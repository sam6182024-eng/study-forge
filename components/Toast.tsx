"use client";

import { useEffect, useSyncExternalStore } from "react";
import { CircleCheck, CircleAlert, X } from "lucide-react";

type Toast = { id: number; message: string; tone: "good" | "bad" };

let current: Toast | null = null;
let nextId = 1;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Shows a short message at the bottom of the screen. A new one replaces the old. */
export function showToast(message: string, tone: Toast["tone"] = "good") {
  current = { id: nextId++, message, tone };
  listeners.forEach((l) => l());
}

function dismiss() {
  current = null;
  listeners.forEach((l) => l());
}

/** Mount once. Announced to screen readers as a polite status update. */
export function Toaster() {
  const toast = useSyncExternalStore(subscribe, () => current, () => null);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(dismiss, 5000);
    return () => clearTimeout(timer);
  }, [toast]);

  return (
    <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-4 bottom-4 z-50 flex justify-center print:hidden">
      {toast && (
        <div
          key={toast.id}
          className="pointer-events-auto flex max-w-md items-start gap-2.5 rounded-xl border border-line bg-surface px-4 py-3 text-sm shadow-lg shadow-black/10"
        >
          {toast.tone === "good" ? (
            <CircleCheck className="mt-0.5 size-4 shrink-0 text-good" />
          ) : (
            <CircleAlert className="mt-0.5 size-4 shrink-0 text-bad" />
          )}
          <span className="flex-1">{toast.message}</span>
          <button onClick={dismiss} aria-label="Dismiss" className="-m-1.5 grid size-7 shrink-0 place-items-center rounded-md text-muted hover:bg-surface-2">
            <X className="size-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
