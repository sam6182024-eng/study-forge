"use client";

import { useState } from "react";
import { ChevronRight, CircleCheck, CircleX, X } from "lucide-react";
import type { MiniQuestion } from "@/lib/schema";
import { MASTERY_THRESHOLD } from "@/lib/store";
import { FormattedText } from "./FormattedText";
import { PageRef } from "./PageRef";

const LETTERS = "ABCDEF";

export type MiniQuizItem = {
  key: string;
  pointId: string;
  /** e.g. "Point 2 · Photosynthesis"; shown above each question in mixed drills. */
  pointLabel?: string;
  question: MiniQuestion;
};

export type PointResults = Record<string, { correct: number; total: number }>;

type Props = {
  items: MiniQuizItem[];
  /** Called once, when the last question is answered and results are shown. */
  onComplete: (results: PointResults) => void;
  onClose: () => void;
  /** Extra actions for the results screen (e.g. "Try again"). */
  resultActions?: React.ReactNode;
  showPointLabels?: boolean;
};

export function MiniQuiz({ items, onComplete, onClose, resultActions, showPointLabels }: Props) {
  const [current, setCurrent] = useState(0);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [results, setResults] = useState<PointResults | null>(null);

  const item = items[current];
  const selected = item ? answers[item.key] : undefined;
  const answered = selected !== undefined;

  function finish() {
    const r: PointResults = {};
    for (const it of items) {
      const s = (r[it.pointId] ??= { correct: 0, total: 0 });
      s.total++;
      if (answers[it.key] === it.question.correctIndex) s.correct++;
    }
    setResults(r);
    onComplete(r);
  }

  if (results) {
    const correct = items.filter((it) => answers[it.key] === it.question.correctIndex).length;
    const pct = Math.round((correct / items.length) * 100);
    const passed = pct >= MASTERY_THRESHOLD;
    const multiple = Object.keys(results).length > 1;

    return (
      <div className="rounded-xl border border-line bg-bg/50 p-5">
        <p className={`text-3xl font-semibold tabular-nums ${passed ? "text-good" : "text-warn"}`}>
          {pct}%
        </p>
        <p className="mt-1 text-sm text-muted">
          {correct} of {items.length} correct ·{" "}
          {multiple
            ? `${Object.values(results).filter((s) => (s.correct / s.total) * 100 >= MASTERY_THRESHOLD).length} of ${Object.keys(results).length} points now mastered`
            : passed
              ? "Point mastered"
              : `Not mastered yet: you need ${MASTERY_THRESHOLD}%`}
        </p>

        <ol className="mt-4 space-y-2">
          {items.map((it, i) => {
            const ok = answers[it.key] === it.question.correctIndex;
            return (
              <li key={it.key} className="flex gap-2.5 text-sm">
                {ok ? (
                  <CircleCheck className="mt-0.5 size-4 shrink-0 text-good" />
                ) : (
                  <CircleX className="mt-0.5 size-4 shrink-0 text-bad" />
                )}
                <div className="min-w-0">
                  {showPointLabels && it.pointLabel && (
                    <p className="text-xs text-muted"><FormattedText text={it.pointLabel} /></p>
                  )}
                  <p>
                    {i + 1}. {it.question.question}
                  </p>
                  {!ok && (
                    <p className="mt-0.5 text-good">
                      Answer: {it.question.options[it.question.correctIndex]}
                    </p>
                  )}
                </div>
              </li>
            );
          })}
        </ol>

        <div className="mt-5 flex flex-wrap gap-2">
          {resultActions}
          <button
            onClick={onClose}
            className="rounded-lg border border-line bg-surface px-4 py-2 text-sm transition hover:bg-surface-2"
          >
            Done
          </button>
        </div>
      </div>
    );
  }

  if (!item) return null;
  const q = item.question;
  const isCorrect = selected === q.correctIndex;

  return (
    <div className="rounded-xl border border-line bg-bg/50 p-5">
      <div className="flex items-center justify-between gap-3 text-xs text-muted">
        <span>
          Question {current + 1} of {items.length}
          {showPointLabels && item.pointLabel && <> · <FormattedText text={item.pointLabel} /></>}
        </span>
        <button
          onClick={onClose}
          aria-label="Stop practising"
          className="rounded-md p-1 transition hover:bg-surface-2 hover:text-ink"
        >
          <X className="size-4" />
        </button>
      </div>
      <div className="mt-2 flex gap-1">
        {items.map((it, i) => {
          const a = answers[it.key];
          const color =
            a === undefined
              ? i === current
                ? "bg-accent/50"
                : "bg-surface-2"
              : a === it.question.correctIndex
                ? "bg-good"
                : "bg-bad";
          return <span key={it.key} className={`h-1 flex-1 rounded-full transition ${color}`} />;
        })}
      </div>

      <p className="mt-4 font-medium leading-relaxed"><FormattedText text={q.question} /></p>

      <div className="mt-3 space-y-2">
        {q.options.map((opt, i) => {
          const isAnswer = i === q.correctIndex;
          const isPicked = i === selected;
          let style = "border-line bg-surface hover:border-accent/60 hover:bg-surface-2";
          if (answered) {
            if (isAnswer) style = "border-good/50 bg-good-soft";
            else if (isPicked) style = "border-bad/50 bg-bad-soft";
            else style = "border-line bg-surface opacity-60";
          }
          return (
            <button
              key={i}
              disabled={answered}
              onClick={() => setAnswers((prev) => ({ ...prev, [item.key]: i }))}
              className={`flex w-full items-start gap-3 rounded-lg border px-3.5 py-2.5 text-start text-sm transition disabled:cursor-default ${style}`}
            >
              <span
                className={`grid size-5 shrink-0 place-items-center rounded text-[11px] font-semibold ${
                  answered && isAnswer
                    ? "bg-good text-accent-ink"
                    : answered && isPicked
                      ? "bg-bad text-accent-ink"
                      : "bg-surface-2 text-muted"
                }`}
              >
                {LETTERS[i]}
              </span>
              <span className="flex-1 leading-5"><FormattedText text={opt} /></span>
            </button>
          );
        })}
      </div>

      {answered && (
        <div
          role="status"
          className={`mt-3 rounded-lg border p-3 text-sm leading-6 ${
            isCorrect ? "border-good/30 bg-good-soft" : "border-bad/30 bg-bad-soft"
          }`}
        >
          <span className={`font-semibold ${isCorrect ? "text-good" : "text-bad"}`}>
            {isCorrect ? "Correct! " : `Not quite. The answer is ${LETTERS[q.correctIndex]}. `}
          </span>
          <FormattedText text={q.explanation} />
          <PageRef page={q.page} />
        </div>
      )}

      <div className="mt-4 flex justify-end">
        <button
          disabled={!answered}
          onClick={() => (current + 1 < items.length ? setCurrent(current + 1) : finish())}
          className="flex items-center gap-1.5 rounded-lg bg-accent px-3.5 py-2 text-sm font-medium text-accent-ink transition hover:opacity-90 disabled:opacity-40"
        >
          {current + 1 < items.length ? "Next" : "See score"}
          <ChevronRight className="size-4" />
        </button>
      </div>
    </div>
  );
}
