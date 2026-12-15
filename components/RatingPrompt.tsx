"use client";

import { useEffect, useRef, useState } from "react";
import { LoaderCircle } from "lucide-react";
import { MAX_FEEDBACK_CHARS, type RatingActivity } from "@/lib/feedback-events";
import { FeedbackError, sendFeedback } from "@/lib/feedback";
import {
  clearPendingRating,
  hasOwnKit,
  keepPendingRating,
  isStudying,
  markRatingLater,
  markRatingSent,
  markRatingShown,
  onRatingPrompt,
  otherPromptWasShown,
  ratingDue,
  readRatingState,
  requestRatingPrompt,
} from "@/lib/rating-prompt";
import { ModalDialog, primaryButton, quietButton } from "./ModalDialog";
import { showToast } from "./Toast";

const RATINGS = [1, 2, 3, 4, 5] as const;
/** Opening StudyForge counts as a pause, once the page has settled. */
const ON_OPEN_DELAY_MS = 3000;
/** A kept rating is retried once per page load, not once per mount (React mounts twice in development). */
let pendingTried = false;

/** "How helpful was StudyForge for your studying?": a 1-5 rating after a real study session (see lib/rating-prompt.ts). */
export function RatingPrompt() {
  const [open, setOpen] = useState(false);
  const [activity, setActivity] = useState<RatingActivity>("flashcards");
  const [rating, setRating] = useState<number | null>(null);
  const [comment, setComment] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<{ message: string; retryable: boolean } | null>(null);
  // Set once the student has answered, so closing the dialog afterwards isn't read as "Maybe later".
  const answered = useRef(false);
  const openRef = useRef(false);

  useEffect(() => {
    const off = onRatingPrompt(() => {
      if (openRef.current || isStudying() || otherPromptWasShown()) return;
      // Never on top of another dialog (planning a test, signing in...).
      if (document.querySelector("dialog[open]")) return;
      const state = readRatingState();
      if (!ratingDue(state, hasOwnKit())) return;
      markRatingShown();
      answered.current = false;
      openRef.current = true;
      setActivity(state.activity ?? "flashcards");
      setRating(null);
      setComment("");
      setError(null);
      setOpen(true);
    });

    // A rating that couldn't be sent last time goes now, quietly.
    const pending = readRatingState().pending;
    if (pending && !pendingTried) {
      pendingTried = true;
      // Cleared before sending, so another open tab doesn't send it too; put back if it fails again.
      clearPendingRating();
      sendFeedback({ type: "rating", ...pending })
        .catch((e: unknown) => {
          if (!(e instanceof FeedbackError) || e.retryable) keepPendingRating(pending);
        });
    }
    requestRatingPrompt(ON_OPEN_DELAY_MS);
    return off;
  }, []);

  function close() {
    openRef.current = false;
    setOpen(false);
  }

  /** The close button, Escape, a tap outside, or "Maybe later". */
  function later() {
    if (answered.current) return;
    if (rating !== null && error?.retryable) {
      // They rated but it didn't send: keep it and send it next time.
      markRatingSent({ rating, comment: comment.trim() || undefined, activity });
      showToast("Thanks! We'll send your rating next time you open StudyForge.");
    } else if (rating !== null && error) {
      markRatingSent();
    } else {
      markRatingLater();
    }
    answered.current = true;
    close();
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (rating === null || sending) return;
    setSending(true);
    setError(null);
    try {
      await sendFeedback({ type: "rating", rating, comment: comment.trim() || undefined, activity });
      markRatingSent();
      answered.current = true;
      close();
      showToast("Thanks! Your feedback was sent.");
    } catch (err) {
      setError({
        message: err instanceof Error ? err.message : "Couldn't send that right now. Please try again.",
        retryable: !(err instanceof FeedbackError) || err.retryable,
      });
    } finally {
      setSending(false);
    }
  }

  return (
    <ModalDialog
      open={open}
      onClose={later}
      labelId="rating-title"
      title="How helpful was StudyForge for your studying?"
      description="Rate your experience from 1 to 5."
    >
      <form onSubmit={submit} className="print:hidden">
        <div role="radiogroup" aria-labelledby="rating-title" className="mt-4 grid grid-cols-5 gap-2">
          {RATINGS.map((n) => (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={rating === n}
              aria-label={n === 1 ? "1, not helpful" : n === 5 ? "5, very helpful" : String(n)}
              onClick={() => setRating(n)}
              className={`min-h-11 rounded-xl border text-lg font-semibold tabular-nums transition ${
                rating === n
                  ? "border-accent bg-accent-soft text-ink"
                  : "border-line bg-bg/60 text-muted hover:bg-surface-2 hover:text-ink"
              }`}
            >
              {n}
            </button>
          ))}
        </div>
        <div className="mt-1.5 flex justify-between gap-3 text-xs text-muted">
          <span>1 = Not helpful</span>
          <span>5 = Very helpful</span>
        </div>

        <label htmlFor="rating-comment" className="mt-4 block text-sm font-medium">
          What&apos;s one thing we could improve?
        </label>
        <textarea
          id="rating-comment"
          rows={3}
          maxLength={MAX_FEEDBACK_CHARS}
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          placeholder="Tell us what worked or what frustrated you..."
          className="mt-1.5 w-full resize-y rounded-xl border border-line bg-bg/60 px-3 py-2.5 text-sm outline-none focus:border-accent"
        />

        {error && (
          <p role="alert" className="mt-2 text-sm text-bad">
            {error.message}
          </p>
        )}

        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <button type="button" onClick={later} className={quietButton}>
            Maybe later
          </button>
          <button type="submit" disabled={rating === null || sending} className={primaryButton}>
            {sending && <LoaderCircle className="size-4 animate-spin" />}
            Submit feedback
          </button>
        </div>
      </form>
    </ModalDialog>
  );
}
