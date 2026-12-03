"use client";

import { useState } from "react";
import { ChevronRight, CircleCheck, CircleX, Repeat, RotateCcw, Trophy } from "lucide-react";
import type { QuizQuestion } from "@/lib/schema";
import { recordQuizResult, resolveMissed } from "@/lib/store";
import { FormattedText } from "./FormattedText";

const LETTERS = "ABCDEF";

export function QuizTab({ kitId, questions }: { kitId: string; questions: QuizQuestion[] }) {
  const [pool, setPool] = useState<QuizQuestion[]>(questions);
  const [current, setCurrent] = useState(0);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [finished, setFinished] = useState(false);
  const [round, setRound] = useState(1);

  const q = pool[current];
  const selected = q ? answers[q.id] : undefined;
  const answered = selected !== undefined;

  function start(next: QuizQuestion[]) {
    setPool(next);
    setCurrent(0);
    setAnswers({});
    setFinished(false);
  }

  function finishExam() {
    const missedIds = pool
      .filter((x) => answers[x.id] !== x.correctIndex)
      .map((x) => x.id);
    if (round === 1) {
      recordQuizResult(kitId, {
        correct: pool.length - missedIds.length,
        total: pool.length,
        missedIds,
      });
    } else {
      resolveMissed(
        kitId,
        pool.map((x) => x.id),
        missedIds,
      );
    }
    setFinished(true);
  }

  if (finished) {
    const correct = pool.filter((x) => answers[x.id] === x.correctIndex);
    const missed = pool.filter((x) => answers[x.id] !== x.correctIndex);
    const pct = Math.round((correct.length / pool.length) * 100);
    const tone = pct >= 80 ? "text-good" : pct >= 50 ? "text-warn" : "text-bad";

    return (
      <div className="mx-auto max-w-2xl">
        <div className="rounded-2xl border border-line bg-bg/50 p-6 text-center">
          <Trophy className={`mx-auto size-8 ${tone}`} />
          <p className="mt-3 text-sm text-muted">
            {round > 1 ? `Retake round ${round - 1} complete` : "Exam complete"}
          </p>
          <p className={`mt-1 text-5xl font-semibold tabular-nums ${tone}`}>{pct}%</p>
          <p className="mt-2 text-sm text-muted">
            {correct.length} correct · {missed.length} missed · {pool.length} total
          </p>
          <div className="mx-auto mt-4 flex h-2 max-w-xs overflow-hidden rounded-full bg-bad-soft">
            <div className="h-full bg-good" style={{ width: `${pct}%` }} />
          </div>
          <div className="mt-6 flex flex-wrap justify-center gap-2">
            {missed.length > 0 && (
              <button
                onClick={() => {
                  setRound((r) => r + 1);
                  start(missed);
                }}
                className="flex items-center gap-2 rounded-lg bg-accent px-4 py-2.5 text-sm font-medium text-accent-ink transition hover:opacity-90"
              >
                <Repeat className="size-4" /> Retake Missed Questions ({missed.length})
              </button>
            )}
            <button
              onClick={() => {
                setRound(1);
                start(questions);
              }}
              className="flex items-center gap-2 rounded-lg border border-line bg-surface px-4 py-2.5 text-sm transition hover:bg-surface-2"
            >
              <RotateCcw className="size-4" /> Restart full exam
            </button>
          </div>
        </div>

        <h3 className="mt-8 text-xs font-semibold uppercase tracking-wider text-muted">
          Breakdown
        </h3>
        <ol className="mt-3 space-y-3">
          {pool.map((item, i) => {
            const ok = answers[item.id] === item.correctIndex;
            return (
              <li
                key={item.id}
                className={`rounded-xl border p-4 ${
                  ok ? "border-good/30 bg-good-soft/60" : "border-bad/30 bg-bad-soft/60"
                }`}
              >
                <div className="flex gap-3">
                  {ok ? (
                    <CircleCheck className="mt-0.5 size-5 shrink-0 text-good" />
                  ) : (
                    <CircleX className="mt-0.5 size-5 shrink-0 text-bad" />
                  )}
                  <div className="min-w-0 text-sm">
                    <p className="font-medium">
                      {i + 1}. <FormattedText text={item.question} />
                    </p>
                    {!ok && (
                      <p className="mt-1.5 text-bad">
                        Your answer: <FormattedText text={item.options[answers[item.id]] ?? "—"} />
                      </p>
                    )}
                    <p className="mt-1 text-good">Correct: <FormattedText text={item.options[item.correctIndex]} /></p>
                    <p className="mt-2 leading-6 text-muted"><FormattedText text={item.explanation} /></p>
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      </div>
    );
  }

  if (!q) return null;
  const isCorrect = selected === q.correctIndex;
  const score = pool.slice(0, current + (answered ? 1 : 0)).filter(
    (x) => answers[x.id] === x.correctIndex,
  ).length;

  return (
    <div className="mx-auto max-w-2xl">
      <div className="flex items-center justify-between text-sm text-muted">
        <span>
          {round > 1 && <span className="mr-2 rounded bg-warn-soft px-1.5 py-0.5 text-xs text-warn">Retake</span>}
          Question {current + 1} of {pool.length}
        </span>
        <span className="tabular-nums">Score: {score}</span>
      </div>
      <div className="mt-3 flex gap-1">
        {pool.map((item, i) => {
          const a = answers[item.id];
          const color =
            a === undefined
              ? i === current
                ? "bg-accent/50"
                : "bg-surface-2"
              : a === item.correctIndex
                ? "bg-good"
                : "bg-bad";
          return <span key={item.id} className={`h-1.5 flex-1 rounded-full transition ${color}`} />;
        })}
      </div>

      <h3 className="mt-6 text-lg leading-relaxed font-medium"><FormattedText text={q.question} /></h3>

      <div className="mt-5 space-y-2.5">
        {q.options.map((opt, i) => {
          const isAnswer = i === q.correctIndex;
          const isPicked = i === selected;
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
              onClick={() => setAnswers((prev) => ({ ...prev, [q.id]: i }))}
              className={`flex w-full items-start gap-3 rounded-xl border px-4 py-3 text-left text-[15px] transition disabled:cursor-default ${style}`}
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
          className={`mt-5 rounded-xl border p-4 text-sm leading-6 ${
            isCorrect ? "border-good/30 bg-good-soft" : "border-bad/30 bg-bad-soft"
          }`}
        >
          <p className={`font-semibold ${isCorrect ? "text-good" : "text-bad"}`}>
            {isCorrect ? "Correct!" : `Not quite — the answer is ${LETTERS[q.correctIndex]}.`}
          </p>
          <p className="mt-1"><FormattedText text={q.explanation} /></p>
        </div>
      )}

      <div className="mt-6 flex justify-end">
        <button
          disabled={!answered}
          onClick={() => (current + 1 < pool.length ? setCurrent(current + 1) : finishExam())}
          className="flex items-center gap-1.5 rounded-lg bg-accent px-4 py-2.5 text-sm font-medium text-accent-ink transition hover:opacity-90 disabled:opacity-40"
        >
          {current + 1 < pool.length ? "Next question" : "See results"}
          <ChevronRight className="size-4" />
        </button>
      </div>
    </div>
  );
}
