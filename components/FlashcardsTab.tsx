"use client";

import { useCallback, useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Flag, Keyboard, RotateCcw } from "lucide-react";
import type { Flashcard } from "@/lib/schema";
import { toggleReview } from "@/lib/store";

type Props = {
  kitId: string;
  cards: Flashcard[];
  review: string[];
};

export function FlashcardsTab({ kitId, cards, review }: Props) {
  const [onlyReview, setOnlyReview] = useState(false);
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);

  const deck = onlyReview ? cards.filter((c) => review.includes(c.id)) : cards;
  // Clamp during render so un-flagging the last card in the filter never leaves us out of range.
  const safeIndex = Math.min(index, Math.max(deck.length - 1, 0));
  const card = deck[safeIndex];
  const flagged = card ? review.includes(card.id) : false;

  const go = useCallback(
    (delta: number) => {
      if (deck.length === 0) return;
      setFlipped(false);
      setIndex((safeIndex + delta + deck.length) % deck.length);
    },
    [deck.length, safeIndex],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.closest("input, textarea, select, [contenteditable=true]")) return;
      if (e.key === " " || e.code === "Space") {
        e.preventDefault();
        setFlipped((f) => !f);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        go(1);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        go(-1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go]);

  return (
    <div className="mx-auto max-w-2xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex rounded-lg border border-line bg-bg/60 p-1 text-sm">
          {[
            { value: false, label: `All (${cards.length})` },
            { value: true, label: `Needs Review (${review.length})` },
          ].map((opt) => (
            <button
              key={opt.label}
              onClick={() => {
                setOnlyReview(opt.value);
                setIndex(0);
                setFlipped(false);
              }}
              className={`rounded-md px-3 py-1.5 transition ${
                onlyReview === opt.value ? "bg-surface text-ink shadow-sm" : "text-muted hover:text-ink"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
        {deck.length > 0 && (
          <span className="text-sm tabular-nums text-muted">
            Card {safeIndex + 1} of {deck.length}
          </span>
        )}
      </div>

      {deck.length > 0 && (
        <div className="mt-3 h-1 overflow-hidden rounded-full bg-surface-2">
          <div
            className="h-full rounded-full bg-accent transition-all duration-300"
            style={{ width: `${((safeIndex + 1) / deck.length) * 100}%` }}
          />
        </div>
      )}

      {!card ? (
        <div className="mt-6 grid h-72 place-items-center rounded-2xl border border-dashed border-line text-center text-sm text-muted">
          <div>
            <Flag className="mx-auto mb-2 size-6" />
            No cards flagged for review yet.
            <br />
            Flag tricky cards while studying to drill them here.
          </div>
        </div>
      ) : (
        <>
          <button
            onClick={() => setFlipped((f) => !f)}
            aria-label={flipped ? "Show question" : "Show answer"}
            className="group mt-6 block h-72 w-full perspective-[1400px] outline-none sm:h-80"
          >
            <div
              className={`relative h-full w-full transition-transform duration-500 ease-out transform-3d ${
                flipped ? "rotate-y-180" : ""
              }`}
            >
              <div className="absolute inset-0 flex flex-col rounded-2xl border border-line bg-surface p-6 shadow-sm backface-hidden group-focus-visible:ring-2 group-focus-visible:ring-accent">
                <span className="text-xs font-medium uppercase tracking-wider text-muted">
                  Question
                </span>
                <p className="m-auto max-h-full overflow-y-auto text-center text-xl leading-relaxed font-medium">
                  {card.front}
                </p>
                <span className="text-center text-xs text-muted">Click or press Space to flip</span>
              </div>
              <div className="absolute inset-0 flex rotate-y-180 flex-col rounded-2xl border border-accent/40 bg-accent-soft p-6 shadow-sm backface-hidden">
                <span className="text-xs font-medium uppercase tracking-wider text-accent">
                  Answer
                </span>
                <p className="m-auto max-h-full overflow-y-auto text-center text-lg leading-relaxed">
                  {card.back}
                </p>
              </div>
            </div>
          </button>

          <div className="mt-5 flex items-center justify-between gap-2">
            <button
              onClick={() => go(-1)}
              className="flex items-center gap-1 rounded-lg border border-line bg-surface px-3 py-2 text-sm transition hover:bg-surface-2"
            >
              <ChevronLeft className="size-4" /> Previous
            </button>
            <div className="flex gap-2">
              <button
                onClick={() => setFlipped((f) => !f)}
                aria-label="Flip card"
                className="rounded-lg border border-line bg-surface p-2 text-muted transition hover:bg-surface-2 hover:text-ink"
              >
                <RotateCcw className="size-4" />
              </button>
              <button
                onClick={() => toggleReview(kitId, card.id)}
                aria-pressed={flagged}
                className={`flex items-center gap-1.5 rounded-lg border px-3 py-2 text-sm transition ${
                  flagged
                    ? "border-warn/40 bg-warn-soft text-warn"
                    : "border-line bg-surface text-muted hover:bg-surface-2 hover:text-ink"
                }`}
              >
                <Flag className={`size-4 ${flagged ? "fill-current" : ""}`} />
                <span className="hidden sm:inline">{flagged ? "Needs review" : "Mark for review"}</span>
              </button>
            </div>
            <button
              onClick={() => go(1)}
              className="flex items-center gap-1 rounded-lg border border-line bg-surface px-3 py-2 text-sm transition hover:bg-surface-2"
            >
              Next <ChevronRight className="size-4" />
            </button>
          </div>

          <p className="mt-6 flex items-center justify-center gap-2 text-xs text-muted">
            <Keyboard className="size-3.5" />
            <kbd className="rounded border border-line bg-surface px-1.5 font-mono">Space</kbd> flip
            <kbd className="rounded border border-line bg-surface px-1.5 font-mono">←</kbd>
            <kbd className="rounded border border-line bg-surface px-1.5 font-mono">→</kbd> navigate
          </p>
        </>
      )}
    </div>
  );
}
