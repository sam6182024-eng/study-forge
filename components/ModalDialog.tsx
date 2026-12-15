"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";

/**
 * A modal dialog (the native <dialog>: focus stays inside, Esc closes) in the app's style.
 * Clicking the dimmed backdrop also closes it, but only a click that starts there: a press that
 * starts inside (selecting a name you typed, dragging a list's scroll bar) and ends outside
 * reports its click on the backdrop too, and used to close the form and lose what was entered.
 */
export function ModalDialog({
  open,
  onClose,
  title,
  description,
  children,
  labelId,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  labelId: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const pressedOnBackdrop = useRef(false);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={labelId}
      onClose={onClose}
      onPointerDown={(e) => {
        pressedOnBackdrop.current = e.target === ref.current;
      }}
      onClick={(e) => {
        if (e.target === ref.current && pressedOnBackdrop.current) onClose();
        pressedOnBackdrop.current = false;
      }}
      className="m-auto w-[min(30rem,calc(100vw-2rem))] rounded-2xl border border-line bg-surface p-0 text-start text-ink shadow-xl backdrop:bg-black/40"
    >
      {open && (
        <div className="p-5 sm:p-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 id={labelId} className="text-lg font-semibold">
                {title}
              </h2>
              {description && <p className="mt-1 text-sm text-muted">{description}</p>}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="-m-1 grid size-9 shrink-0 place-items-center rounded-lg text-muted hover:bg-surface-2"
            >
              <X className="size-4" />
            </button>
          </div>
          {children}
        </div>
      )}
    </dialog>
  );
}

export const primaryButton =
  "flex min-h-10 items-center justify-center gap-1.5 rounded-lg bg-accent px-4 text-sm font-medium text-accent-ink transition hover:opacity-90 disabled:opacity-40";
export const quietButton =
  "flex min-h-10 items-center justify-center gap-1.5 rounded-lg px-4 text-sm text-muted hover:bg-surface-2 hover:text-ink disabled:opacity-40";
export const dangerButton =
  "flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-bad/40 px-4 text-sm font-medium text-bad transition hover:bg-bad/10 disabled:opacity-40";
