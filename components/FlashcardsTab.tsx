"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Award,
  CalendarCheck,
  ChevronLeft,
  ChevronRight,
  Flag,
  Keyboard,
  Layers,
  PencilLine,
  RotateCcw,
} from "lucide-react";
import type { Flashcard } from "@/lib/schema";
import { recordCardReview, removeFlashcard, toggleReview, type SavedKit } from "@/lib/store";
import { noteRatingActivity, requestRatingPrompt, setStudying } from "@/lib/rating-prompt";
import { setTypeAnswers, useTypeAnswers } from "@/lib/type-answers";
import { ReportProblem } from "./ReportProblem";
import { FormattedText } from "./FormattedText";
import { PageRef } from "./PageRef";
import {
  daysBetween,
  describeDays,
  dueCards,
  intervalFor,
  isMastered,
  MASTERED_BOX,
  MAX_BOX,
  nextDueDay,
  shortDays,
  useToday,
  type Rating,
} from "@/lib/srs";

type Mode = "due" | "all" | "review";

/** Ignore shortcuts while typing in a field. */
function typing(e: KeyboardEvent) {
  return (e.target as HTMLElement).closest("input, textarea, select, [contenteditable=true]");
}

export function FlashcardsTab({ saved }: { saved: SavedKit }) {
  const cards = saved.kit.flashcards;
  const today = useToday();
  const due = dueCards(cards, saved.srs, today, saved.exam?.date);
  const [mode, setMode] = useState<Mode>("due");
  // Bumped to start a fresh due session (new queue snapshot).
  const [session, setSession] = useState(0);

  const options: { value: Mode; label: string }[] = [
    { value: "due", label: `Due (${due.length})` },
    { value: "all", label: `All (${cards.length})` },
    { value: "review", label: `Flagged (${saved.review.length})` },
  ];

  return (
    <div className="mx-auto max-w-2xl">
      <MasteryMeter saved={saved} dueCount={due.length} />
      <div className="mt-4 flex rounded-lg border border-line bg-bg/60 p-1 text-sm sm:w-fit">
        {options.map((opt) => (
          <button
            key={opt.value}
            onClick={() => {
              setMode(opt.value);
              setSession((s) => s + 1);
            }}
            className={`min-w-0 flex-1 rounded-md px-2 py-1.5 leading-snug transition min-[400px]:px-3 sm:flex-none sm:whitespace-nowrap ${
              mode === opt.value ? "bg-surface text-ink shadow-sm" : "text-muted hover:text-ink"
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>

      {mode === "due" ? (
        <DueSession
          key={session}
          saved={saved}
          initialQueue={due.map((c) => c.id)}
          today={today}
          onRestart={() => setSession((s) => s + 1)}
          onBrowse={() => setMode("all")}
        />
      ) : (
        <BrowseDeck
          key={mode}
          kitId={saved.id}
          kitTitle={saved.kit.title}
          deck={mode === "review" ? cards.filter((c) => saved.review.includes(c.id)) : cards}
          review={saved.review}
          emptyReview={mode === "review"}
        />
      )}
    </div>
  );
}

/** Live "14 / 20 mastered" counter; updates as cards are rated or flagged. */
function MasteryMeter({ saved, dueCount }: { saved: SavedKit; dueCount: number }) {
  const cards = saved.kit.flashcards;
  const mastered = cards.filter((c) => isMastered(c.id, saved.srs, saved.review)).length;
  const flagged = cards.filter((c) => saved.review.includes(c.id)).length;
  const pct = cards.length ? (mastered / cards.length) * 100 : 0;
  return (
    <div
      className="rounded-xl border border-line bg-bg/50 px-4 py-3"
      title={`A card is mastered at level ${MASTERED_BOX} of ${MAX_BOX} and not flagged for review. Good moves a card up one level, Easy two, and Again sends it back to level 1.`}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className="flex items-center gap-2 text-sm font-medium" aria-live="polite">
          <Award className={`size-4 ${mastered === cards.length && cards.length > 0 ? "text-good" : "text-accent"}`} />
          <span className="tabular-nums">
            {mastered} / {cards.length}
          </span>{" "}
          mastered
        </p>
        <p className="text-xs tabular-nums text-muted">
          {dueCount} due · {flagged} flagged
        </p>
      </div>
      <div
        role="progressbar"
        aria-label="Flashcards mastered"
        aria-valuemin={0}
        aria-valuemax={cards.length}
        aria-valuenow={mastered}
        className="mt-2 h-2 overflow-hidden rounded-full bg-surface-2"
      >
        <div className="h-full rounded-full bg-good transition-all duration-500" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

/* ---------------- due session: flip (or type an answer), then rate ---------------- */

const RATINGS: { rating: Rating; label: string; key: string; style: string }[] = [
  {
    rating: "again",
    label: "Again",
    key: "1",
    style: "border-bad/40 bg-bad-soft text-bad hover:border-bad/70",
  },
  {
    rating: "good",
    label: "Good",
    key: "2",
    style: "border-line bg-surface text-ink hover:bg-surface-2",
  },
  {
    rating: "easy",
    label: "Easy",
    key: "3",
    style: "border-good/40 bg-good-soft text-good hover:border-good/70",
  },
];

function DueSession({
  saved,
  initialQueue,
  today,
  onRestart,
  onBrowse,
}: {
  saved: SavedKit;
  initialQueue: string[];
  today: string;
  onRestart: () => void;
  onBrowse: () => void;
}) {
  const cards = saved.kit.flashcards;
  // A snapshot taken when the session starts, so rated cards don't reshuffle the deck.
  const [queue, setQueue] = useState(initialQueue);
  const [reviewed, setReviewed] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const typeAnswers = useTypeAnswers();
  // The keyboard opens by itself only once the student is typing: not when the tab first opens.
  const [focusAnswer, setFocusAnswer] = useState(false);

  const card = cards.find((c) => c.id === queue[0]);
  const box = card ? (saved.srs?.[card.id]?.box ?? 0) : 0;

  const rate = useCallback(
    (rating: Rating) => {
      if (!card) return;
      recordCardReview(saved.id, card.id, rating);
      noteRatingActivity("flashcards", saved.sourceNames);
      setReviewed((n) => n + 1);
      setFlipped(false);
      // "Again" comes back at the end of this session; the others are done for now.
      setQueue((q) => (rating === "again" ? [...q.slice(1), q[0]] : q.slice(1)));
    },
    [card, saved.id, saved.sourceNames],
  );

  // No rating popup while cards are on screen; a finished session is a good pause to ask.
  const inSession = Boolean(card);
  useEffect(() => {
    if (!inSession) return;
    setStudying(true);
    return () => setStudying(false);
  }, [inSession]);
  const sessionDone = !card && reviewed > 0;
  useEffect(() => {
    if (sessionDone) requestRatingPrompt(1500);
  }, [sessionDone]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (typing(e) || !card) return;
      if (e.key === " " || e.code === "Space") {
        // A typed answer stays on screen until it's rated, so there's nothing to flip.
        if (typeAnswers) return;
        e.preventDefault();
        setFlipped((f) => !f);
      } else if (flipped) {
        const match = RATINGS.find((r) => r.key === e.key);
        if (match) {
          e.preventDefault();
          rate(match.rating);
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [card, flipped, rate, typeAnswers]);

  if (!card) {
    const stillDue = dueCards(cards, saved.srs, today, saved.exam?.date).length;
    const next = nextDueDay(cards, saved.srs, today, saved.exam?.date);
    return (
      <div className="mt-6 rounded-2xl border border-line bg-surface p-6 text-center">
        <CalendarCheck className="pop-in mx-auto size-8 text-good" />
        <p className="mt-3 text-lg font-medium">
          {reviewed > 0 ? "Session done" : "All caught up"}
        </p>
        <p className="mt-1 text-sm text-muted">
          {reviewed > 0 && `You reviewed ${reviewed} card${reviewed === 1 ? "" : "s"}. `}
          {stillDue > 0
            ? `${stillDue} card${stillDue === 1 ? " is" : "s are"} due now.`
            : next
              ? `Next card due ${describeDays(daysBetween(today, next))}.`
              : "No cards are scheduled."}
        </p>
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          {stillDue > 0 && (
            <button
              onClick={onRestart}
              className="flex items-center gap-2 rounded-lg bg-accent px-4 py-2.5 text-sm font-medium text-accent-ink transition hover:opacity-90"
            >
              <RotateCcw className="size-4" /> Study due cards
            </button>
          )}
          <button
            onClick={onBrowse}
            className="flex items-center gap-2 rounded-lg border border-line bg-surface px-4 py-2.5 text-sm transition hover:bg-surface-2"
          >
            <Layers className="size-4" /> Browse all cards
          </button>
        </div>
      </div>
    );
  }

  const total = reviewed + queue.length;
  const flagged = saved.review.includes(card.id);

  return (
    <>
      <div className="mt-4 flex items-center justify-between text-sm text-muted">
        {/* Where the card stands, in words: the spaced-repetition box number alone means little. */}
        <span>{box === 0 ? "New card" : box < MASTERED_BOX ? "Learning" : `Mastered · level ${box} of ${MAX_BOX}`}</span>
        <span className="tabular-nums">{queue.length} left</span>
      </div>
      <div className="mt-3 h-1 overflow-hidden rounded-full bg-surface-2">
        <div
          className="h-full rounded-full bg-accent transition-all duration-300"
          style={{ width: `${(reviewed / total) * 100}%` }}
        />
      </div>

      <button
        type="button"
        role="switch"
        aria-checked={typeAnswers}
        onClick={() => {
          setFocusAnswer(!typeAnswers);
          setTypeAnswers(!typeAnswers);
        }}
        className="mt-3 flex min-h-11 items-center gap-2 text-sm text-muted transition hover:text-ink"
      >
        <PencilLine className="size-4" />
        Type my answers
        <span
          aria-hidden
          className={`flex h-5 w-9 items-center rounded-full border p-0.5 transition ${
            typeAnswers ? "justify-end border-accent bg-accent" : "justify-start border-muted bg-surface-2"
          }`}
        >
          <span className={`size-3.5 rounded-full ${typeAnswers ? "bg-accent-ink" : "bg-muted"}`} />
        </span>
      </button>

      {typeAnswers ? (
        <TypedCard
          // A fresh, empty box for every card, including one that comes straight back after "Again".
          key={`${card.id}-${reviewed}`}
          card={card}
          revealed={flipped}
          autoFocus={focusAnswer}
          onReveal={() => {
            setFocusAnswer(true);
            setFlipped(true);
          }}
        />
      ) : (
        <FlipCard card={card} flipped={flipped} onFlip={() => setFlipped((f) => !f)} />
      )}

      <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
        <FlagButton kitId={saved.id} cardId={card.id} flagged={flagged} />
        {!flipped ? (
          <button
            onClick={() => {
              if (typeAnswers) setFocusAnswer(true);
              setFlipped(true);
            }}
            className="min-h-11 rounded-lg bg-accent px-5 text-sm font-medium text-accent-ink transition hover:opacity-90"
          >
            Show answer
          </button>
        ) : (
          <div className="grid w-full grid-cols-2 gap-2 min-[360px]:grid-cols-4 sm:flex sm:w-auto">
            {RATINGS.map(({ rating, label, style }) => (
              <button
                key={rating}
                onClick={() => rate(rating)}
                aria-label={`${label}: see this card again ${describeDays(intervalFor(box, rating))}`}
                className={`flex min-h-12 flex-col items-center justify-center rounded-lg border px-2 py-1.5 text-sm font-medium transition sm:px-4 ${style}`}
              >
                {label}
                <span className="text-xs font-normal tabular-nums opacity-80">
                  {shortDays(intervalFor(box, rating))}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      <ReportProblem
        key={card.id}
        kitTitle={saved.kit.title}
        item={{ kind: "card", front: card.front, back: card.back }}
        remove={() => removeFlashcard(saved.id, card.id)}
        onRemoved={() => {
          setFlipped(false);
          setQueue((q) => q.filter((id) => id !== card.id));
        }}
        className="mt-4 flex justify-center"
      />

      <p className="mt-4 flex flex-wrap items-center justify-center gap-2 text-xs text-muted pointer-coarse:hidden">
        <Keyboard className="size-3.5" />
        <kbd className="rounded border border-line bg-surface px-1.5 font-mono">{typeAnswers ? "Enter" : "Space"}</kbd>{" "}
        {typeAnswers ? "show answer" : "flip"}
        <kbd className="rounded border border-line bg-surface px-1.5 font-mono">1</kbd>
        <kbd className="rounded border border-line bg-surface px-1.5 font-mono">2</kbd>
        <kbd className="rounded border border-line bg-surface px-1.5 font-mono">3</kbd> again /
        good / easy
      </p>
    </>
  );
}

/** Long enough for any flashcard answer; just stops a huge paste. */
const MAX_ANSWER_CHARS = 1000;

/**
 * Answer from memory, then compare with the back of the card. Nothing is marked or saved: the
 * student rates themselves with the usual buttons.
 */
function TypedCard({
  card,
  revealed,
  autoFocus,
  onReveal,
}: {
  card: Flashcard;
  revealed: boolean;
  autoFocus: boolean;
  onReveal: () => void;
}) {
  const [answer, setAnswer] = useState("");
  const result = useRef<HTMLDivElement>(null);

  // The box the student was typing in is gone: move to the answer, so it's in view and read out.
  useEffect(() => {
    if (revealed) result.current?.focus();
  }, [revealed]);

  return (
    <div className="mt-3 rounded-2xl border border-line bg-surface p-5 shadow-sm sm:p-6">
      <span className="text-xs font-medium uppercase tracking-wider text-muted">Question</span>
      <p className="mt-2 text-lg leading-relaxed font-medium wrap-anywhere">
        <FormattedText text={card.front} />
      </p>
      {revealed ? (
        <div ref={result} tabIndex={-1} className="mt-4 grid gap-3 outline-none sm:grid-cols-2">
          <div className="rounded-xl border border-line bg-bg/60 p-4">
            <span className="text-xs font-medium uppercase tracking-wider text-muted">Your answer</span>
            {answer.trim() ? (
              <p className="mt-2 leading-relaxed whitespace-pre-wrap wrap-anywhere">{answer.trim()}</p>
            ) : (
              <p className="mt-2 leading-relaxed text-muted">You left this blank.</p>
            )}
          </div>
          <div className="rounded-xl border border-accent/40 bg-accent-soft p-4">
            <span className="text-xs font-medium uppercase tracking-wider text-accent">Answer</span>
            <p className="mt-2 leading-relaxed wrap-anywhere">
              <FormattedText text={card.back} />
            </p>
            <PageRef page={card.page} />
          </div>
          <p className="text-sm text-muted sm:col-span-2">Compare the two, then choose how well you knew it.</p>
        </div>
      ) : (
        // 16px text: iPhones zoom the page in on anything smaller.
        <textarea
          aria-label="Your answer"
          dir="auto"
          rows={3}
          autoFocus={autoFocus}
          value={answer}
          maxLength={MAX_ANSWER_CHARS}
          onChange={(e) => setAnswer(e.target.value)}
          onKeyDown={(e) => {
            // Enter also confirms a word on Chinese, Japanese and Korean keyboards: that isn't "done".
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              onReveal();
            }
          }}
          enterKeyHint="done"
          placeholder="Type what you remember…"
          className="mt-4 block w-full resize-none rounded-xl border border-line bg-bg/60 p-3 text-base outline-none placeholder:text-muted focus:border-accent focus:ring-2 focus:ring-accent/30"
        />
      )}
    </div>
  );
}

/* ---------------- browse: all cards or flagged ones ---------------- */

/** Flip through a deck. Without a kitId (a shared, read-only kit) cards can't be flagged. */
export function BrowseDeck({
  kitId,
  kitTitle,
  deck,
  review,
  emptyReview,
}: {
  kitId: string | null;
  kitTitle: string;
  deck: Flashcard[];
  review: string[];
  emptyReview: boolean;
}) {
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const touchStart = useRef<{ x: number; y: number } | null>(null);

  // Clamp during render so un-flagging the last card in the filter never leaves us out of range.
  const safeIndex = Math.min(index, Math.max(deck.length - 1, 0));
  const card = deck[safeIndex];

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
      if (typing(e)) return;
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

  if (!card) {
    return (
      <div className="mt-6 grid h-72 place-items-center rounded-2xl border border-dashed border-line text-center text-sm text-muted">
        <div>
          <Flag className="mx-auto mb-2 size-6" />
          {emptyReview ? (
            <>
              No cards flagged for review yet.
              <br />
              Flag tricky cards while studying to drill them here.
            </>
          ) : (
            "This kit has no flashcards."
          )}
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="mt-4 flex justify-end text-sm tabular-nums text-muted">
        Card {safeIndex + 1} of {deck.length}
      </div>
      <div className="mt-3 h-1 overflow-hidden rounded-full bg-surface-2">
        <div
          className="h-full rounded-full bg-accent transition-all duration-300"
          style={{ width: `${((safeIndex + 1) / deck.length) * 100}%` }}
        />
      </div>

      {/* Swipe left or right for the next or previous card. */}
      <div
        onTouchStart={(e) => {
          const t = e.touches[0];
          touchStart.current = { x: t.clientX, y: t.clientY };
        }}
        onTouchEnd={(e) => {
          const start = touchStart.current;
          touchStart.current = null;
          if (!start) return;
          const t = e.changedTouches[0];
          const dx = t.clientX - start.x;
          if (Math.abs(dx) > 50 && Math.abs(dx) > 1.5 * Math.abs(t.clientY - start.y)) go(dx < 0 ? 1 : -1);
        }}
      >
        <FlipCard card={card} flipped={flipped} onFlip={() => setFlipped((f) => !f)} />
      </div>

      <div className="mt-5 flex items-center justify-between gap-2">
        <button
          onClick={() => go(-1)}
          className="flex min-h-11 items-center gap-1 rounded-lg border border-line bg-surface px-3 text-sm transition hover:bg-surface-2"
        >
          <ChevronLeft className="size-4" /> Previous
        </button>
        <div className="flex gap-2">
          <button
            onClick={() => setFlipped((f) => !f)}
            aria-label="Flip card"
            className="grid size-11 place-items-center rounded-lg border border-line bg-surface text-muted transition hover:bg-surface-2 hover:text-ink"
          >
            <RotateCcw className="size-4" />
          </button>
          {kitId && <FlagButton kitId={kitId} cardId={card.id} flagged={review.includes(card.id)} />}
        </div>
        <button
          onClick={() => go(1)}
          className="flex min-h-11 items-center gap-1 rounded-lg border border-line bg-surface px-3 text-sm transition hover:bg-surface-2"
        >
          Next <ChevronRight className="size-4" />
        </button>
      </div>

      <ReportProblem
        key={card.id}
        kitTitle={kitTitle}
        item={{ kind: "card", front: card.front, back: card.back }}
        remove={kitId ? () => removeFlashcard(kitId, card.id) : undefined}
        onRemoved={() => setFlipped(false)}
        className="mt-4 flex justify-center"
      />

      <p className="mt-4 flex items-center justify-center gap-2 text-xs text-muted pointer-coarse:hidden">
        <Keyboard className="size-3.5" />
        <kbd className="rounded border border-line bg-surface px-1.5 font-mono">Space</kbd> flip
        <kbd className="rounded border border-line bg-surface px-1.5 font-mono">←</kbd>
        <kbd className="rounded border border-line bg-surface px-1.5 font-mono">→</kbd> navigate
      </p>
      <p className="mt-4 text-center text-xs text-muted pointer-fine:hidden">Swipe for the next card</p>
    </>
  );
}

/* ---------------- shared pieces ---------------- */

export function FlipCard({
  card,
  flipped,
  onFlip,
}: {
  card: Flashcard;
  flipped: boolean;
  onFlip: () => void;
}) {
  return (
    <button
      onClick={onFlip}
      className="group mt-6 block h-72 w-full perspective-[1400px] outline-none sm:h-80"
    >
      <div
        className={`relative h-full w-full transition-transform duration-500 ease-out transform-3d ${
          flipped ? "rotate-y-180" : ""
        }`}
      >
        {/* Only the side facing the student is read out, so the answer isn't spoiled. */}
        <div
          aria-hidden={flipped}
          className="absolute inset-0 flex flex-col rounded-2xl border border-line bg-surface p-6 shadow-sm backface-hidden group-focus-visible:ring-2 group-focus-visible:ring-accent"
        >
          <span className="text-xs font-medium uppercase tracking-wider text-muted">Question</span>
          <p className="m-auto max-h-full overflow-y-auto text-center text-xl leading-relaxed font-medium">
            <FormattedText text={card.front} />
          </p>
          <span className="text-center text-xs text-muted">
            <span className="pointer-coarse:hidden">Click or press Space to flip</span>
            <span className="pointer-fine:hidden">Tap to see the answer</span>
          </span>
        </div>
        <div
          aria-hidden={!flipped}
          className="absolute inset-0 flex rotate-y-180 flex-col rounded-2xl border border-accent/40 bg-accent-soft p-6 shadow-sm backface-hidden"
        >
          <span className="text-xs font-medium uppercase tracking-wider text-accent">Answer</span>
          <p className="m-auto max-h-full overflow-y-auto text-center text-lg leading-relaxed">
            <FormattedText text={card.back} />
          </p>
          <PageRef page={card.page} className="mb-1 justify-center" />
          <span className="text-center text-xs text-ink/75">
            <span className="pointer-coarse:hidden">Click or press Space to flip back</span>
            <span className="pointer-fine:hidden">Tap to flip back</span>
          </span>
        </div>
      </div>
    </button>
  );
}

function FlagButton({ kitId, cardId, flagged }: { kitId: string; cardId: string; flagged: boolean }) {
  return (
    <button
      onClick={() => toggleReview(kitId, cardId)}
      aria-pressed={flagged}
      className={`flex min-h-11 items-center gap-1.5 rounded-lg border px-3 text-sm transition ${
        flagged
          ? "border-warn/40 bg-warn-soft text-warn"
          : "border-line bg-surface text-muted hover:bg-surface-2 hover:text-ink"
      }`}
    >
      <Flag className={`size-4 ${flagged ? "fill-current" : ""}`} />
      <span>{flagged ? "Flagged" : "Flag for review"}</span>
    </button>
  );
}
