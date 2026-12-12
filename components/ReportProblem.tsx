"use client";

import { useState } from "react";
import { MessageSquareWarning } from "lucide-react";
import type { ReportReason } from "@/lib/feedback-events";
import type { FeedbackRequest } from "@/lib/feedback-events";
import { sendFeedback } from "@/lib/feedback";
import { showToast } from "./Toast";

type ReportItem = Extract<FeedbackRequest, { type: "report" }>["item"];

const REASONS: { id: ReportReason; card: string; question: string }[] = [
  { id: "wrong", card: "The answer is wrong", question: "The marked answer is wrong" },
  { id: "confusing", card: "It's confusing", question: "The question is confusing" },
  { id: "not-in-notes", card: "It's not in my notes", question: "It's not in my notes" },
];

/**
 * "Report a problem" for a flashcard or quiz question. Sends the report, and when `remove` is
 * given (the student's own kit) takes the item out of the kit. `onRemoved` runs after a removal
 * so the screen can move on.
 */
export function ReportProblem({
  kitTitle,
  item,
  remove,
  onRemoved,
  className = "",
}: {
  kitTitle: string;
  item: ReportItem;
  remove?: () => boolean;
  onRemoved?: () => void;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const noun = item.kind === "card" ? "card" : "question";

  function report(reason: ReportReason) {
    setOpen(false);
    const removed = remove?.() ?? false;
    showToast(
      removed
        ? `Thanks for reporting it. That ${noun} has been removed from this kit.`
        : remove
          ? `Thanks for reporting it. It's the last ${noun} in this kit, so it stays.`
          : "Thanks for reporting it.",
    );
    if (removed) onRemoved?.();
    sendFeedback({ type: "report", reason, kitTitle, item }).catch(() => {
      showToast(
        removed
          ? `The ${noun} was removed, but the report couldn't be sent. Check your connection.`
          : "The report couldn't be sent. Check your connection and try again.",
        "bad",
      );
    });
  }

  return (
    <div className={className}>
      {open ? (
        <div className="rounded-xl border border-line bg-surface p-3 text-sm">
          <p className="font-medium">What&apos;s wrong with this {noun}?</p>
          {remove && <p className="mt-0.5 text-xs text-muted">It will be removed from this kit.</p>}
          <div className="mt-2.5 flex flex-wrap gap-2">
            {REASONS.map((r) => (
              <button
                key={r.id}
                onClick={() => report(r.id)}
                className="min-h-9 rounded-lg border border-line bg-bg/60 px-3 text-xs transition hover:border-accent/60 hover:bg-surface-2"
              >
                {item.kind === "card" ? r.card : r.question}
              </button>
            ))}
            <button onClick={() => setOpen(false)} className="min-h-9 px-2 text-xs text-muted hover:text-ink">
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <button
          onClick={() => setOpen(true)}
          className="flex min-h-9 items-center gap-1.5 rounded-lg px-2 text-xs text-muted transition hover:bg-surface-2 hover:text-ink"
        >
          <MessageSquareWarning className="size-3.5" /> Report a problem
        </button>
      )}
    </div>
  );
}
