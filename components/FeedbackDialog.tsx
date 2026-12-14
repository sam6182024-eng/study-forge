"use client";

import { useRef, useState } from "react";
import { LoaderCircle, MessageSquareHeart, X } from "lucide-react";
import { FEEDBACK_MOODS, MAX_FEEDBACK_CHARS } from "@/lib/feedback-events";
import { sendFeedback } from "@/lib/feedback";
import { showToast } from "./Toast";

const MOOD_LABELS: Record<(typeof FEEDBACK_MOODS)[number], string> = {
  love: "😍 Loving it",
  ok: "🙂 It's OK",
  frustrated: "😣 Frustrated",
};

/** A "Send feedback" button that opens a small form in a modal dialog. */
export function FeedbackButton({ className = "" }: { className?: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [mood, setMood] = useState<(typeof FEEDBACK_MOODS)[number] | undefined>();
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function close() {
    dialog.current?.close();
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (message.trim().length < 2 || sending) return;
    setSending(true);
    setError(null);
    try {
      await sendFeedback({ type: "feedback", message, mood });
      close();
      setMessage("");
      setMood(undefined);
      showToast("Thanks! Your feedback was sent.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't send that. Please try again.");
    } finally {
      setSending(false);
    }
  }

  return (
    <>
      <button
        onClick={() => {
          setError(null);
          dialog.current?.showModal();
        }}
        className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2 text-accent underline-offset-4 hover:underline ${className}`}
      >
        <MessageSquareHeart className="size-4" /> Send feedback
      </button>

      <dialog
        ref={dialog}
        aria-labelledby="feedback-title"
        onClick={(e) => e.target === dialog.current && close()}
        className="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-2xl border border-line bg-surface p-0 text-start text-ink shadow-xl backdrop:bg-black/40"
      >
        <form onSubmit={submit} className="p-5 sm:p-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 id="feedback-title" className="text-lg font-semibold">
                How&apos;s StudyForge working for you?
              </h2>
              <p className="mt-1 text-sm text-muted">Ideas, bugs, anything confusing. It all helps.</p>
            </div>
            <button type="button" onClick={close} aria-label="Close" className="-m-1 grid size-9 place-items-center rounded-lg text-muted hover:bg-surface-2">
              <X className="size-4" />
            </button>
          </div>

          <div role="radiogroup" aria-label="How do you feel about it?" className="mt-4 flex flex-wrap gap-2">
            {FEEDBACK_MOODS.map((m) => (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={mood === m}
                onClick={() => setMood(mood === m ? undefined : m)}
                className={`min-h-9 rounded-full border px-3.5 text-sm transition ${
                  mood === m ? "border-accent bg-accent-soft text-ink" : "border-line bg-bg/60 text-muted hover:text-ink"
                }`}
              >
                {MOOD_LABELS[m]}
              </button>
            ))}
          </div>

          <label htmlFor="feedback-message" className="mt-4 block text-sm font-medium">
            Your message
          </label>
          <textarea
            id="feedback-message"
            required
            rows={5}
            maxLength={MAX_FEEDBACK_CHARS}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="What should we improve?"
            className="mt-1.5 w-full resize-y rounded-xl border border-line bg-bg/60 px-3 py-2.5 text-sm outline-none focus:border-accent"
          />
          <p className="mt-1 flex justify-between text-xs text-muted">
            <span>Please don&apos;t include personal details.</span>
            <span className="tabular-nums">
              {message.length} / {MAX_FEEDBACK_CHARS}
            </span>
          </p>

          {error && (
            <p role="alert" className="mt-3 text-sm text-bad">
              {error}
            </p>
          )}

          <div className="mt-5 flex justify-end gap-2">
            <button type="button" onClick={close} className="min-h-10 rounded-lg px-4 text-sm text-muted hover:bg-surface-2 hover:text-ink">
              Cancel
            </button>
            <button
              type="submit"
              disabled={sending || message.trim().length < 2}
              className="flex min-h-10 items-center gap-1.5 rounded-lg bg-accent px-4 text-sm font-medium text-accent-ink transition hover:opacity-90 disabled:opacity-40"
            >
              {sending && <LoaderCircle className="size-4 animate-spin" />} Send
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}
