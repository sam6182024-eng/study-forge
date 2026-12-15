"use client";

import { useEffect, useRef, useState } from "react";
import {
  ChevronRight,
  Keyboard,
  CircleCheck,
  CircleX,
  ListChecks,
  MessageCircleQuestion,
  Play,
  Repeat,
  RotateCcw,
} from "lucide-react";
import type { QuizQuestion } from "@/lib/schema";
import { readHistory, recordQuizResult, removeQuestion, resolveMissed, type ExamAttempt } from "@/lib/store";
import { noteRatingActivity, requestRatingPrompt, setStudying } from "@/lib/rating-prompt";
import { noteStudied } from "@/lib/sign-in-prompt";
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
      noteStudied([kitId]);
      noteRatingActivity("exam", readHistory().find((k) => k.id === kitId)?.sourceNames ?? []);
      // After the score has had a moment on screen.
      requestRatingPrompt(2500);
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
  // The sizes smaller than the kit, then "all" when the kit fits in the largest size. A bigger kit
  // already has the largest size in the list, so nothing is added (it showed "15" twice).
  const sizes: number[] = options.filter((n) => n < total);
  if (total <= options[options.length - 1]) sizes.push(total);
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
  shortcuts = true,
  notSaved,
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
  /** Keys 1–6 / A–F answer and Enter moves on (off on the home page, where the exam is a preview). */
  shortcuts?: boolean;
  /** Under the score when it isn't kept (a shared link): how to keep scores. */
  notSaved?: React.ReactNode;
}) {
  const saver = record ?? (kitId ? kitRecord(kitId) : null);
  // Null until the student picks how many questions to take.
  const [pool, setPool] = useState<QuizQuestion[] | null>(() => (startWith ? pick(questions, startWith) : null));
  const [current, setCurrent] = useState(0);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [finished, setFinished] = useState(false);
  const [round, setRound] = useState(1);
  // Results: the missed questions first, since those are the ones worth reading.
  const [onlyMissed, setOnlyMissed] = useState(true);
  const topRef = useRef<HTMLDivElement>(null);
  const footerRef = useRef<HTMLDivElement>(null);

  // No rating popup while an exam is under way.
  const inExam = pool !== null && !finished;
  useEffect(() => {
    if (!inExam) return;
    setStudying(true);
    return () => setStudying(false);
  }, [inExam]);

  const q = pool?.[current];
  const selected = q ? answers[q.id] : undefined;
  const answered = selected !== undefined;

  function start(next: QuizQuestion[] | null) {
    setPool(next);
    setCurrent(0);
    setAnswers({});
    setFinished(false);
    setOnlyMissed(true);
  }

  function answer(i: number) {
    if (!q || answered) return;
    setAnswers((prev) => ({ ...prev, [q.id]: i }));
    // Keep the explanation and the Next button on screen (phones especially).
    requestAnimationFrame(() => footerRef.current?.scrollIntoView({ block: "nearest" }));
  }

  function advance() {
    if (!pool || !answered) return;
    if (current + 1 < pool.length) {
      setCurrent(current + 1);
      // Back to the top of the question if it has scrolled away.
      requestAnimationFrame(() => {
        const top = topRef.current;
        if (top && top.getBoundingClientRect().top < 140) top.scrollIntoView({ block: "start" });
      });
    } else finishExam();
  }

  useEffect(() => {
    if (!shortcuts || !q || finished) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement;
      if (target.closest("input, textarea, select, [contenteditable=true]")) return;
      if (!answered) {
        const key = e.key.toLowerCase();
        const i = /^[1-6]$/.test(key) ? Number(key) - 1 : "abcdef".indexOf(key);
        if (key.length === 1 && i >= 0 && i < q.options.length) {
          e.preventDefault();
          answer(i);
        }
      } else if (e.key === "Enter" || e.key === "ArrowRight") {
        // Enter on a focused button already presses that button.
        if (e.key === "Enter" && target.closest("button, a, summary")) return;
        e.preventDefault();
        advance();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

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
    // The score, not the middle of the answers list.
    requestAnimationFrame(() => {
      const top = topRef.current;
      if (top && top.getBoundingClientRect().top < 140) top.scrollIntoView({ block: "start" });
    });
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
    const verdict =
      pct === 100
        ? "Perfect score. You know this material."
        : pct >= 80
          ? "Strong result. A quick look at the misses below and you're there."
          : pct >= 50
            ? "Good progress. Go through the misses below, then retake them."
            : "A start. Read the explanations below, then retake the missed questions.";
    const shown = onlyMissed && missed.length > 0 ? missed : pool;

    return (
      <div ref={topRef} className="mx-auto max-w-2xl scroll-mt-36">
        <div className="rounded-2xl border border-line bg-bg/50 p-6 text-center">
          <p className="text-sm text-muted">
            {round > 1 ? `Retake round ${round - 1} complete` : "Exam complete"}
          </p>
          <ScoreRing percent={pct} className={tone} />
          <p className="mt-3 text-sm tabular-nums text-muted">
            {correct.length} correct · {missed.length} missed · {pool.length} total
          </p>
          <p className="mx-auto mt-2 max-w-sm text-sm text-pretty">{verdict}</p>
          {!saver && notSaved && (
            <p role="note" className="mx-auto mt-3 max-w-sm rounded-lg border border-line bg-surface px-3 py-2 text-xs leading-5 text-muted text-pretty">
              {notSaved}
            </p>
          )}
          <div className="mt-6 flex flex-wrap justify-center gap-2">
            {missed.length > 0 && (
              <button
                onClick={() => {
                  setRound((r) => r + 1);
                  start(missed);
                }}
                className="flex items-center gap-2 rounded-lg bg-accent px-4 py-2.5 text-sm font-medium text-accent-ink transition hover:opacity-90"
              >
                <Repeat className="size-4" /> Retake missed questions ({missed.length})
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

        <div className="mt-8 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">Answers explained</h2>
          {missed.length > 0 && missed.length < pool.length && (
            <div role="group" aria-label="Show" className="flex rounded-lg border border-line bg-bg/60 p-0.5 text-xs">
              {[
                { value: true, label: `Missed (${missed.length})` },
                { value: false, label: `All (${pool.length})` },
              ].map((opt) => (
                <button
                  key={opt.label}
                  aria-pressed={onlyMissed === opt.value}
                  onClick={() => setOnlyMissed(opt.value)}
                  className={`min-h-8 rounded-md px-3 transition ${
                    onlyMissed === opt.value ? "bg-surface font-medium text-ink shadow-sm" : "text-muted hover:text-ink"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}
        </div>
        <ol className="mt-3 space-y-3">
          {shown.map((item) => {
            const i = pool.indexOf(item);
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
      <div ref={topRef} className="flex scroll-mt-36 items-center justify-between text-sm text-muted">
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
              onClick={() => answer(i)}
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
                  <RotateCcw className="size-3.5" /> This goes to Review when you finish, so you can try it again.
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

      <div ref={footerRef} className="mt-6 flex scroll-mb-6 flex-wrap items-start justify-between gap-3">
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
          onClick={advance}
          className="flex items-center gap-1.5 rounded-lg bg-accent px-4 py-2.5 text-sm font-medium text-accent-ink transition hover:opacity-90 disabled:opacity-40"
        >
          {current + 1 < pool.length ? "Next question" : "See results"}
          <ChevronRight className="size-4" />
        </button>
      </div>
      {shortcuts && (
        <p className="mt-5 flex flex-wrap items-center justify-center gap-2 text-xs text-muted pointer-coarse:hidden">
          <Keyboard className="size-3.5" aria-hidden />
          <kbd className="rounded border border-line bg-surface px-1.5 font-mono">1</kbd>–
          <kbd className="rounded border border-line bg-surface px-1.5 font-mono">{q.options.length}</kbd> answer
          <kbd className="ml-1 rounded border border-line bg-surface px-1.5 font-mono">Enter</kbd> next question
        </p>
      )}
    </div>
  );
}

/** The score as a ring that fills on arrival (a plain number for reduced motion; see globals.css). */
function ScoreRing({ percent, className }: { percent: number; className: string }) {
  return (
    <div className={`relative mx-auto mt-3 size-32 ${className}`}>
      <svg viewBox="0 0 120 120" className="size-full -rotate-90" aria-hidden>
        <circle cx="60" cy="60" r="52" fill="none" strokeWidth="10" className="stroke-surface-2" />
        <circle
          cx="60"
          cy="60"
          r="52"
          fill="none"
          strokeWidth="10"
          strokeLinecap="round"
          pathLength={100}
          strokeDasharray="100"
          strokeDashoffset={100 - percent}
          className="ring-fill stroke-current"
        />
      </svg>
      <p className="pop-in absolute inset-0 grid place-items-center text-4xl font-semibold tabular-nums">
        {percent}%
      </p>
    </div>
  );
}
