"use client";

import { useState } from "react";
import {
  ChevronRight,
  CircleCheck,
  CircleX,
  ListChecks,
  MessageCircleQuestion,
  Play,
  Repeat,
  RotateCcw,
  Trophy,
} from "lucide-react";
import type { QuizQuestion } from "@/lib/schema";
import { recordQuizResult, removeQuestion, resolveMissed, type ExamAttempt } from "@/lib/store";
import { topicScores, type WeakTopic } from "@/lib/insights";
import { FormattedText } from "./FormattedText";
import { ReportProblem } from "./ReportProblem";
import { ExamHistoryChart, TopicBreakdown, WeakTopicList } from "./ExamProgress";

/** Past exams and weak topics for the setup screen (saved kits only). */
export type ExamProgressData = { attempts: ExamAttempt[]; weak: WeakTopic[] };

/** Where an exam's results go. A saved kit uses its own; a mock exam spreads them over its kits. */
export type ExamRecord = {
  /** A first attempt finished: save the score and park the misses in Review. */
  result: (final: QuizQuestion[], answers: Record<string, number>) => void;
  /** A retake of missed questions finished: clear the ones now answered right. */
  retake: (attemptedIds: string[], stillMissedIds: string[]) => void;
  /** Removes a reported question for good. False if it can't (a kit keeps at least one). */
  remove: (questionId: string) => boolean;
};

function kitRecord(kitId: string): ExamRecord {
  return {
    result: (final, answers) => {
      const missedIds = final.filter((x) => answers[x.id] !== x.correctIndex).map((x) => x.id);
      recordQuizResult(kitId, {
        correct: final.length - missedIds.length,
        total: final.length,
        missedIds,
        topics: topicScores(final, answers),
      });
    },
    retake: (attemptedIds, stillMissedIds) => resolveMissed(kitId, attemptedIds, stillMissedIds),
    remove: (questionId) => removeQuestion(kitId, questionId),
  };
}

const LETTERS = "ABCDEF";
const EXAM_SIZES = [5, 10, 15] as const;

/** `count` questions in random order (all of them if there are fewer). */
function pickQuestions(questions: QuizQuestion[], count: number) {
  const shuffled = [...questions];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled.slice(0, count);
}

/** Pick how many questions before the exam starts. */
function ExamSetup({
  total,
  onStart,
  progress,
  options,
  from,
  title,
  defaultSize,
}: {
  total: number;
  onStart: (count: number) => void;
  progress?: ExamProgressData;
  options: readonly number[];
  from: string;
  title: string;
  defaultSize: number;
}) {
  const sizes: number[] = options.filter((n) => n < total);
  if (total <= options[options.length - 1]) sizes.push(total);
  else sizes.push(options[options.length - 1]);
  const [count, setCount] = useState(sizes.includes(defaultSize) ? defaultSize : sizes[sizes.length - 1]);
  return (
    <div className="mx-auto max-w-md rounded-2xl border border-line bg-bg/50 p-6 text-center">
      <ListChecks className="mx-auto size-8 text-accent" />
      <h2 className="mt-3 text-lg font-semibold">{title}</h2>
      <p className="mt-1 text-sm text-muted">
        How many questions? They&apos;re drawn at random from {from} {total}.
      </p>
      <div role="radiogroup" aria-label="Number of questions" className="mt-5 flex justify-center gap-2">
        {sizes.map((n) => (
          <button
            key={n}
            role="radio"
            aria-checked={count === n}
            onClick={() => setCount(n)}
            className={`min-w-16 rounded-xl border px-4 py-3 text-lg font-semibold tabular-nums transition ${
              count === n
                ? "border-accent bg-accent-soft text-ink"
                : "border-line bg-surface text-muted hover:bg-surface-2 hover:text-ink"
            }`}
          >
            {n}
            {n === total && !options.includes(n) && (
              <span className="block text-[10px] font-normal uppercase tracking-wider">all</span>
            )}
          </button>
        ))}
      </div>
      <button
        onClick={() => onStart(count)}
        className="mt-6 inline-flex items-center gap-2 rounded-lg bg-accent px-5 py-2.5 text-sm font-medium text-accent-ink transition hover:opacity-90"
      >
        <Play className="size-4" /> Start {count}-question exam
      </button>
      {progress && (progress.attempts.length > 0 || progress.weak.length > 0) && (
        <div className="mt-6 space-y-5 border-t border-line pt-5">
          <ExamHistoryChart attempts={progress.attempts} />
          <WeakTopicList topics={progress.weak} />
        </div>
      )}
    </div>
  );
}

/**
 * Exam mode. With a kitId, the score and missed questions are saved (misses
 * go to the Review tab); without one (a shared, read-only kit) nothing is saved.
 * A mock exam passes its own `record`, `pick` and wording instead.
 */
export function QuizTab({
  kitId,
  kitTitle,
  questions,
  progress,
  onExplain,
  record,
  pick = pickQuestions,
  sizes = EXAM_SIZES,
  defaultSize = 10,
  from = "this kit's",
  title = "Exam mode",
  titleFor,
  startWith,
  reportable = true,
}: {
  kitId: string | null;
  kitTitle: string;
  questions: QuizQuestion[];
  progress?: ExamProgressData;
  /** Shows "Explain more" on missed questions (saved kits only). */
  onExplain?: (question: QuizQuestion, picked: number | undefined) => void;
  /** Where results go, instead of the kit's own. */
  record?: ExamRecord;
  /** Chooses `count` of the questions. */
  pick?: (questions: QuizQuestion[], count: number) => QuizQuestion[];
  sizes?: readonly number[];
  defaultSize?: number;
  /** "this kit's", as in "drawn at random from this kit's 15". */
  from?: string;
  title?: string;
  /** The kit a question came from, when that varies (for reports). */
  titleFor?: (question: QuizQuestion) => string;
  /** Skip the setup screen and start straight away with this many questions (the home page preview). */
  startWith?: number;
  /** Show "Report a problem" under each question. */
  reportable?: boolean;
}) {
  const saver = record ?? (kitId ? kitRecord(kitId) : null);
  // Null until the student picks how many questions to take.
  const [pool, setPool] = useState<QuizQuestion[] | null>(() => (startWith ? pick(questions, startWith) : null));
  const [current, setCurrent] = useState(0);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [finished, setFinished] = useState(false);
  const [round, setRound] = useState(1);

  const q = pool?.[current];
  const selected = q ? answers[q.id] : undefined;
  const answered = selected !== undefined;

  function start(next: QuizQuestion[] | null) {
    setPool(next);
    setCurrent(0);
    setAnswers({});
    setFinished(false);
  }

  if (!pool) {
    return (
      <ExamSetup
        total={questions.length}
        progress={progress}
        options={sizes}
        defaultSize={defaultSize}
        from={from}
        title={title}
        onStart={(count) => {
          setRound(1);
          start(pick(questions, count));
        }}
      />
    );
  }

  function finishExam(final: QuizQuestion[] | null = pool) {
    if (!final) return;
    const missedIds = final
      .filter((x) => answers[x.id] !== x.correctIndex)
      .map((x) => x.id);
    if (!saver) {
      // Read-only kit: nothing to save.
    } else if (round === 1) {
      saver.result(final, answers);
    } else {
      saver.retake(
        final.map((x) => x.id),
        missedIds,
      );
    }
    setPool(final);
    setFinished(true);
  }

  /** A reported question leaves this exam too: it doesn't count towards the score. */
  function dropQuestion(id: string) {
    if (!pool) return;
    const next = pool.filter((x) => x.id !== id);
    if (next.length === 0) return start(null);
    if (current >= next.length) return finishExam(next);
    setPool(next);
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
                setFinished(false);
                setPool(null);
              }}
              className="flex items-center gap-2 rounded-lg border border-line bg-surface px-4 py-2.5 text-sm transition hover:bg-surface-2"
            >
              <RotateCcw className="size-4" /> New exam
            </button>
          </div>
        </div>

        {titleFor && (
          <TopicBreakdown heading="By kit" topics={topicScores(pool.map((x) => ({ ...x, topic: titleFor(x) })), answers)} />
        )}
        <TopicBreakdown topics={topicScores(pool, answers)} />

        <h2 className="mt-8 text-xs font-semibold uppercase tracking-wider text-muted">
          Breakdown
        </h2>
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
                    {titleFor && (
                      <p className="mt-0.5 text-xs text-muted">
                        From <FormattedText text={titleFor(item)} />
                      </p>
                    )}
                    {!ok && (
                      <p className="mt-1.5 text-bad">
                        Your answer: <FormattedText text={item.options[answers[item.id]] ?? "—"} />
                      </p>
                    )}
                    <p className="mt-1 text-good">Correct: <FormattedText text={item.options[item.correctIndex]} /></p>
                    <p className="mt-2 leading-6 text-muted"><FormattedText text={item.explanation} /></p>
                    {!ok && onExplain && (
                      <button
                        onClick={() => onExplain(item, answers[item.id])}
                        className="mt-2 flex min-h-9 items-center gap-1.5 rounded-lg border border-line bg-surface px-3 text-xs transition hover:bg-surface-2"
                      >
                        <MessageCircleQuestion className="size-3.5" /> Explain more
                      </button>
                    )}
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

      <h2 className="mt-6 text-lg leading-relaxed font-medium"><FormattedText text={q.question} /></h2>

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
            {isCorrect ? "Correct!" : `Not quite. The answer is ${LETTERS[q.correctIndex]}.`}
          </p>
          {isCorrect ? (
            <p className="mt-1"><FormattedText text={q.explanation} /></p>
          ) : (
            <>
              <p className="mt-2 font-medium">
                Why {LETTERS[q.correctIndex]} (<FormattedText text={q.options[q.correctIndex]} />) is right:
              </p>
              <p className="mt-0.5"><FormattedText text={q.explanation} /></p>
              {saver && (
                <p className="mt-2 flex items-center gap-1.5 text-xs text-muted">
                  <RotateCcw className="size-3.5" /> Parked in Review when you finish, so you can retry it.
                </p>
              )}
              {onExplain && (
                <button
                  onClick={() => onExplain(q, selected)}
                  className="mt-3 flex min-h-9 items-center gap-1.5 rounded-lg border border-line bg-surface px-3 text-xs transition hover:bg-surface-2"
                >
                  <MessageCircleQuestion className="size-3.5" /> Still confused? Explain more
                </button>
              )}
            </>
          )}
        </div>
      )}

      <div className="mt-6 flex flex-wrap items-start justify-between gap-3">
        {reportable ? (
          <ReportProblem
            key={q.id}
            kitTitle={titleFor?.(q) ?? kitTitle}
            item={{
              kind: "question",
              question: q.question,
              options: q.options,
              correctIndex: q.correctIndex,
              explanation: q.explanation,
            }}
            remove={saver ? () => saver.remove(q.id) : undefined}
            onRemoved={() => dropQuestion(q.id)}
            className="min-w-0 flex-[1_1_9rem]"
          />
        ) : (
          <span />
        )}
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
