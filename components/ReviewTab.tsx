"use client";

import { useRef, useState } from "react";
import { CircleCheck, CircleX, Flag, Layers, ListChecks, MessageCircleQuestion, PartyPopper, RotateCcw, Trophy } from "lucide-react";
import type { Flashcard, QuizQuestion } from "@/lib/schema";
import {
  quizPercent,
  resolveMissed,
  toggleReview,
  type SavedKit,
} from "@/lib/store";
import { FormattedText } from "./FormattedText";
import { PageRef } from "./PageRef";

const LETTERS = "ABCDEF";

type Item =
  | { kind: "card"; card: Flashcard }
  | { kind: "question"; question: QuizQuestion };

function queueFor(saved: SavedKit): Item[] {
  const flagged = new Set(saved.review);
  const missed = new Set(saved.quizResult?.missedIds ?? []);
  return [
    ...saved.kit.flashcards
      .filter((card) => flagged.has(card.id))
      .map((card) => ({ kind: "card" as const, card })),
    ...saved.kit.quiz
      .filter((question) => missed.has(question.id))
      .map((question) => ({ kind: "question" as const, question })),
  ];
}

export function ReviewTab({
  saved,
  onExplain,
  onGoTo,
}: {
  saved: SavedKit;
  /** "Explain more" on a question answered wrong again (opens Ask). */
  onExplain?: (question: QuizQuestion, picked: number | undefined) => void;
  /** Opens another tab, from the empty queue: the exam and flashcards are what fill it. */
  onGoTo?: (tab: "quiz" | "flashcards") => void;
}) {
  const items = queueFor(saved);
  const percent = quizPercent(saved.quizResult);
  const [index, setIndex] = useState(0);
  // Items cleared in this visit, so emptying the queue gets a "well done" instead of "nothing here".
  const [cleared, setCleared] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [picked, setPicked] = useState<number | undefined>();

  const done = items.length > 0 && index >= items.length;
  const item = done ? undefined : items[index];
  const itemKey = item
    ? item.kind === "card"
      ? `c-${item.card.id}`
      : `q-${item.question.id}`
    : "done";
  const [seenKey, setSeenKey] = useState(itemKey);
  if (seenKey !== itemKey) {
    setSeenKey(itemKey);
    setRevealed(false);
    setPicked(undefined);
  }

  const tone =
    percent == null ? "text-muted" : percent >= 80 ? "text-good" : percent >= 50 ? "text-warn" : "text-bad";

  return (
    <div className="mx-auto max-w-2xl">
      <div className="rounded-2xl border border-line bg-bg/50 p-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-muted">Your review pile</p>
            <p className="mt-1 text-sm text-muted">
              {items.length === 0
                ? "Flagged cards and missed questions show up here and stay after a refresh."
                : `${items.length} item${items.length === 1 ? "" : "s"} waiting · flagged cards, then missed questions.`}
            </p>
          </div>
          {percent != null && saved.quizResult && (
            <div className="text-right">
              <p className="flex items-center justify-end gap-1.5 text-xs text-muted">
                <Trophy className={`size-3.5 ${tone}`} /> Last exam
              </p>
              <p className={`text-3xl font-semibold tabular-nums ${tone}`}>{percent}%</p>
              <p className="text-xs tabular-nums text-muted">
                {saved.quizResult.correct}/{saved.quizResult.total}
              </p>
            </div>
          )}
        </div>
      </div>

      {items.length === 0 && cleared > 0 ? (
        <div className="mt-6 rounded-2xl border border-good/30 bg-good-soft/50 p-6 text-center">
          <PartyPopper className="pop-in mx-auto size-8 text-good" />
          <p className="mt-3 text-lg font-medium">Review pile cleared</p>
          <p className="mt-1 text-sm text-muted">
            You cleared {cleared} item{cleared === 1 ? "" : "s"}. Everything you flagged or missed is now sorted.
          </p>
        </div>
      ) : items.length === 0 ? (
        <div className="mt-6 grid min-h-64 place-items-center rounded-2xl border border-dashed border-line px-6 py-8 text-center">
          <div>
            <Flag className="mx-auto size-6 text-muted" aria-hidden />
            <p className="mt-3 font-medium">Nothing to review yet</p>
            <p className="mx-auto mt-1 max-w-sm text-sm text-muted">
              Questions you miss in a practice exam and flashcards you flag land here, so you can go over them again.
            </p>
            {onGoTo && (
              <div className="mt-5 flex flex-wrap justify-center gap-2">
                <button
                  type="button"
                  onClick={() => onGoTo("quiz")}
                  className="flex min-h-10 items-center gap-2 rounded-lg bg-accent px-4 text-sm font-medium text-accent-ink transition hover:opacity-90"
                >
                  <ListChecks className="size-4" aria-hidden /> Take a practice exam
                </button>
                <button
                  type="button"
                  onClick={() => onGoTo("flashcards")}
                  className="flex min-h-10 items-center gap-2 rounded-lg border border-line bg-surface px-4 text-sm transition hover:bg-surface-2"
                >
                  <Layers className="size-4" aria-hidden /> Study flashcards
                </button>
              </div>
            )}
          </div>
        </div>
      ) : done ? (
        <div className="mt-6 rounded-2xl border border-line bg-surface p-6 text-center">
          <CircleCheck className="mx-auto size-8 text-good" />
          <p className="mt-3 text-lg font-medium">This pass is done</p>
          <p className="mt-1 text-sm text-muted">
            {items.length} item{items.length === 1 ? "" : "s"} still waiting for the next pass.
          </p>
          <button
            onClick={() => setIndex(0)}
            className="mx-auto mt-5 flex items-center gap-2 rounded-lg bg-accent px-4 py-2.5 text-sm font-medium text-accent-ink transition hover:opacity-90"
          >
            <RotateCcw className="size-4" /> Review again
          </button>
        </div>
      ) : item?.kind === "card" ? (
        <CardStep
          card={item.card}
          index={index}
          total={items.length}
          revealed={revealed}
          onReveal={() => setRevealed(true)}
          onKeep={() => setIndex((i) => i + 1)}
          onKnow={() => {
            toggleReview(saved.id, item.card.id);
            setCleared((n) => n + 1);
          }}
        />
      ) : item ? (
        <QuestionStep
          question={item.question}
          index={index}
          total={items.length}
          picked={picked}
          onPick={setPicked}
          onExplain={onExplain}
          onNext={() => {
            const correct = picked === item.question.correctIndex;
            if (correct) {
              resolveMissed(saved.id, [item.question.id], []);
              setCleared((n) => n + 1);
            } else setIndex((i) => i + 1);
          }}
        />
      ) : null}
    </div>
  );
}

function StepMeta({ index, total, label }: { index: number; total: number; label: string }) {
  return (
    <div className="mt-6 flex items-center justify-between text-sm text-muted">
      <span className="flex items-center gap-2">
        <ListChecks className="size-4" />
        {label}
      </span>
      <span className="tabular-nums">
        {index + 1} of {total}
      </span>
    </div>
  );
}

function CardStep({
  card,
  index,
  total,
  revealed,
  onReveal,
  onKeep,
  onKnow,
}: {
  card: Flashcard;
  index: number;
  total: number;
  revealed: boolean;
  onReveal: () => void;
  onKeep: () => void;
  onKnow: () => void;
}) {
  return (
    <div>
      <StepMeta index={index} total={total} label="Flagged flashcard" />
      <div className="mt-4 rounded-2xl border border-line bg-surface p-6">
        <p className="text-xs font-medium uppercase tracking-wider text-muted">Question</p>
        <p className="mt-3 text-lg leading-relaxed font-medium"><FormattedText text={card.front} /></p>
        {revealed && (
          <div className="mt-4 rounded-xl border border-accent/30 bg-accent-soft p-4">
            <p className="text-xs font-medium uppercase tracking-wider text-accent">Answer</p>
            <p className="mt-2 leading-relaxed"><FormattedText text={card.back} /></p>
            <PageRef page={card.page} />
          </div>
        )}
      </div>
      <div className="mt-4 flex flex-wrap justify-end gap-2">
        {!revealed ? (
          <button
            onClick={onReveal}
            className="rounded-lg bg-accent px-4 py-2.5 text-sm font-medium text-accent-ink transition hover:opacity-90"
          >
            Show answer
          </button>
        ) : (
          <>
            <button
              onClick={onKeep}
              className="rounded-lg border border-line bg-surface px-4 py-2.5 text-sm transition hover:bg-surface-2"
            >
              Still learning
            </button>
            <button
              onClick={onKnow}
              className="flex items-center gap-1.5 rounded-lg bg-accent px-4 py-2.5 text-sm font-medium text-accent-ink transition hover:opacity-90"
            >
              <CircleCheck className="size-4" /> Know it
            </button>
          </>
        )}
      </div>
    </div>
  );
}

function QuestionStep({
  question,
  index,
  total,
  picked,
  onPick,
  onNext,
  onExplain,
}: {
  question: QuizQuestion;
  index: number;
  total: number;
  picked: number | undefined;
  onPick: (index: number) => void;
  onNext: () => void;
  onExplain?: (question: QuizQuestion, picked: number | undefined) => void;
}) {
  const answered = picked !== undefined;
  const correct = picked === question.correctIndex;
  const footerRef = useRef<HTMLDivElement>(null);

  return (
    <div>
      <StepMeta index={index} total={total} label="Missed question" />
      <h2 className="mt-4 text-lg leading-relaxed font-medium"><FormattedText text={question.question} /></h2>
      <div className="mt-4 space-y-2.5">
        {question.options.map((opt, i) => {
          const isAnswer = i === question.correctIndex;
          const isPicked = i === picked;
          let style = "border-line bg-surface hover:border-accent/60 hover:bg-surface-2";
          if (answered) {
            if (isAnswer) style = "border-good/50 bg-good-soft text-ink";
            else if (isPicked) style = "border-bad/50 bg-bad-soft text-ink";
            else style = "border-line bg-surface opacity-60";
          }
          return (
            <button
              key={i}
              disabled={answered}
              onClick={() => {
                onPick(i);
                // Keep the explanation and the Next button on screen (phones especially).
                requestAnimationFrame(() => footerRef.current?.scrollIntoView({ block: "nearest" }));
              }}
              className={`flex w-full items-start gap-3 rounded-xl border px-4 py-3 text-start text-[15px] transition disabled:cursor-default ${style}`}
            >
              <span
                className={`grid size-6 shrink-0 place-items-center rounded-md text-xs font-semibold ${
                  answered && isAnswer
                    ? "bg-good text-accent-ink"
                    : answered && isPicked
                      ? "bg-bad text-accent-ink"
                      : "bg-surface-2 text-muted"
                }`}
              >
                {LETTERS[i]}
              </span>
              <span className="flex-1 leading-6"><FormattedText text={opt} /></span>
              {answered && isAnswer && <CircleCheck className="size-5 shrink-0 text-good" />}
              {answered && isPicked && !isAnswer && <CircleX className="size-5 shrink-0 text-bad" />}
            </button>
          );
        })}
      </div>
      {answered && (
        <div
          role="status"
          className={`mt-4 rounded-xl border p-4 text-sm leading-6 ${
            correct ? "border-good/30 bg-good-soft" : "border-bad/30 bg-bad-soft"
          }`}
        >
          <p className={`font-semibold ${correct ? "text-good" : "text-bad"}`}>
            {correct
              ? "Right this time. It's off your review pile."
              : `Not yet. The answer is ${LETTERS[question.correctIndex]}, so it stays in your review pile.`}
          </p>
          {!correct && (
            <p className="mt-2 font-medium">
              Why {LETTERS[question.correctIndex]} (<FormattedText text={question.options[question.correctIndex]} />) is right:
            </p>
          )}
          <p className={correct ? "mt-1" : "mt-0.5"}>
            <FormattedText text={question.explanation} />
          </p>
          <PageRef page={question.page} />
          {!correct && onExplain && (
            <button
              onClick={() => onExplain(question, picked)}
              className="mt-3 flex min-h-9 items-center gap-1.5 rounded-lg border border-line bg-surface px-3 text-xs transition hover:bg-surface-2"
            >
              <MessageCircleQuestion className="size-3.5" /> Still confused? Explain more
            </button>
          )}
        </div>
      )}
      {answered && (
        <div ref={footerRef} className="mt-4 flex scroll-mb-6 justify-end">
          <button
            onClick={onNext}
            className="rounded-lg bg-accent px-4 py-2.5 text-sm font-medium text-accent-ink transition hover:opacity-90"
          >
            {correct ? "Next" : "Keep and continue"}
          </button>
        </div>
      )}
    </div>
  );
}
