"use client";

import { useEffect, useState } from "react";
import { ChevronDown, Crosshair, Play, RotateCcw, Target } from "lucide-react";
import type { LearningPoint } from "@/lib/schema";
import {
  MASTERY_THRESHOLD,
  masteryStatus,
  pointPercent,
  recordMastery,
  type MasteryStatus,
  type SavedKit,
} from "@/lib/store";
import { MiniQuiz, type MiniQuizItem } from "./MiniQuiz";
import { Paragraphs } from "./Paragraphs";
import { FormattedText } from "./FormattedText";
import { LOCALE } from "@/lib/locale";
import { noteStudied } from "@/lib/sign-in-prompt";
import { setStudying } from "@/lib/rating-prompt";

const STATUS: Record<MasteryStatus, { label: string; className: string; bar: string }> = {
  unattempted: { label: "Not started", className: "bg-surface-2 text-muted border-line", bar: "bg-surface-2" },
  review: { label: "Needs review", className: "bg-warn-soft text-warn border-warn/30", bar: "bg-warn" },
  mastered: { label: "Mastered", className: "bg-good-soft text-good border-good/30", bar: "bg-good" },
};

/** "Mastered · 100%", or "Not started". */
function statusText(status: MasteryStatus, percent: number | null | undefined) {
  return percent == null ? STATUS[status].label : `${STATUS[status].label} · ${percent}%`;
}

function itemsFor(points: LearningPoint[]): MiniQuizItem[] {
  return points.flatMap((lp) =>
    lp.miniQuiz.map((question, i) => ({
      key: `${lp.id}#${i}`,
      pointId: lp.id,
      pointLabel: `Point ${lp.number} · ${lp.title}`,
      question,
    })),
  );
}

export function MasteryTab({ saved }: { saved: SavedKit }) {
  const points = saved.kit.learningPoints;
  const mastery = saved.mastery ?? {};
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [practising, setPractising] = useState<{ pointId: string; run: number } | null>(null);
  // No rating popup while a mini-quiz is open.
  const quizOpen = practising !== null;
  useEffect(() => {
    if (!quizOpen) return;
    setStudying(true);
    return () => setStudying(false);
  }, [quizOpen]);
  const [drill, setDrill] = useState<{ items: MiniQuizItem[]; run: number } | null>(null);

  if (points.length === 0) {
    return (
      <div className="mx-auto max-w-md py-10 text-center">
        <Target className="mx-auto size-8 text-muted" />
        <p className="mt-3 font-medium">No mastery points in this kit</p>
        <p className="mt-1 text-sm leading-6 text-muted">
          This kit was made before mastery points were added. Make it again from the same files to
          get its main ideas, each with a short quiz.
        </p>
      </div>
    );
  }

  const statusOf = (lp: LearningPoint) => masteryStatus(mastery[lp.id]);
  const masteredCount = points.filter((lp) => statusOf(lp) === "mastered").length;
  const unmastered = points.filter((lp) => statusOf(lp) !== "mastered");
  const pct = Math.round((masteredCount / points.length) * 100);

  function toggle(id: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function startDrill() {
    setPractising(null);
    setDrill({ items: itemsFor(unmastered), run: Date.now() });
  }

  return (
    <div className="mx-auto max-w-3xl">
      {/* Overall progress */}
      <div className="rounded-xl border border-line bg-bg/50 p-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-muted">
              Overall mastery
            </p>
            <p className="mt-1 text-2xl font-semibold tabular-nums">
              {masteredCount} / {points.length}{" "}
              <span className="text-base font-normal text-muted">points mastered</span>
            </p>
          </div>
          {unmastered.length > 0 ? (
            <button
              onClick={startDrill}
              disabled={drill !== null}
              className="flex items-center gap-2 rounded-lg bg-accent px-4 py-2.5 text-sm font-medium text-accent-ink transition hover:opacity-90 disabled:opacity-40"
            >
              <Crosshair className="size-4" /> Practise points you haven&apos;t mastered ({unmastered.length})
            </button>
          ) : (
            <span className="rounded-lg bg-good-soft px-3 py-2 text-sm font-medium text-good">
              All points mastered
            </span>
          )}
        </div>
        <div
          className="mt-4 h-2 overflow-hidden rounded-full bg-surface-2"
          role="progressbar"
          aria-valuenow={masteredCount}
          aria-valuemin={0}
          aria-valuemax={points.length}
          aria-label="Points mastered"
        >
          <div className="h-full rounded-full bg-good transition-all duration-500" style={{ width: `${pct}%` }} />
        </div>
        <p className="mt-2 text-xs text-muted">
          A point is mastered when its latest mini-quiz score is {MASTERY_THRESHOLD}% or higher.
        </p>
      </div>

      {/* Remediation drill: questions from every unmastered point */}
      {drill && (
        <div className="mt-5">
          <p className="mb-2 text-sm font-medium">
            Remediation drill · {new Set(drill.items.map((i) => i.pointId)).size} points ·{" "}
            {drill.items.length} questions
          </p>
          <MiniQuiz
            key={drill.run}
            items={drill.items}
            showPointLabels
            onComplete={(results) => {
              recordMastery(saved.id, results);
              noteStudied([saved.id]);
            }}
            onClose={() => setDrill(null)}
          />
        </div>
      )}

      {/* Learning point cards */}
      <ol className={`mt-5 space-y-3 ${drill ? "hidden" : ""}`}>
        {points.map((lp) => {
          const score = mastery[lp.id];
          const status = statusOf(lp);
          const open = expanded.has(lp.id);
          const isPractising = practising?.pointId === lp.id;
          const percent = pointPercent(score);

          return (
            <li key={lp.id} className="relative overflow-hidden rounded-xl border border-line bg-surface">
              <button
                onClick={() => toggle(lp.id)}
                aria-expanded={open}
                className="flex w-full items-center gap-3 px-4 py-3.5 text-start transition hover:bg-surface-2/60"
              >
                <span className="shrink-0 rounded-md bg-accent-soft px-2 py-1 text-xs font-semibold text-accent">
                  Point {lp.number}
                </span>
                <span className="min-w-0 flex-1 font-medium"><FormattedText text={lp.title} /></span>
                <span
                  className={`hidden shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-medium tabular-nums sm:inline ${STATUS[status].className}`}
                >
                  {statusText(status, percent)}
                </span>
                <ChevronDown
                  className={`size-4 shrink-0 text-muted transition ${open ? "rotate-180" : ""}`}
                />
              </button>
              {/* Badge on its own line on small screens */}
              <div className="px-4 pb-3 sm:hidden">
                <span
                  className={`rounded-full border px-2.5 py-0.5 text-xs font-medium tabular-nums ${STATUS[status].className}`}
                >
                  {statusText(status, percent)}
                </span>
              </div>
              {/* The latest mini-quiz score, as a strip along the card's bottom edge. */}
              {percent != null && (
                <div
                  role="progressbar"
                  aria-label={`Point ${lp.number} latest score`}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={percent}
                  className="absolute inset-x-0 bottom-0 h-1 bg-surface-2"
                >
                  <div className={`h-full transition-all duration-500 ${STATUS[status].bar}`} style={{ width: `${percent}%` }} />
                </div>
              )}

              {open && (
                <div className="border-t border-line px-4 py-4">
                  <p className="text-xs font-semibold uppercase tracking-wider text-muted">
                    What you&apos;ll learn
                  </p>
                  <p className="mt-1 leading-7"><FormattedText text={lp.objective} /></p>
                  <p className="mt-4 text-xs font-semibold uppercase tracking-wider text-muted">
                    Explanation
                  </p>
                  <Paragraphs
                    text={lp.keyExplanation}
                    className="mt-1 space-y-3 leading-7 text-ink/90"
                  />
                  {lp.example && (
                    <div className="mt-4 rounded-xl border border-accent/30 bg-accent-soft p-4">
                      <p className="text-xs font-semibold uppercase tracking-wider text-accent">
                        Worked example
                      </p>
                      <Paragraphs text={lp.example} className="mt-1 space-y-2 leading-7 whitespace-pre-line" />
                    </div>
                  )}

                  {percent != null && score && (
                    <p className="mt-4 text-xs text-muted">
                      Last score: {score.correct}/{score.total} ({percent}%) ·{" "}
                      {new Date(score.attemptedAt).toLocaleDateString(LOCALE, {
                        month: "short",
                        day: "numeric",
                      })}
                    </p>
                  )}

                  <div className="mt-4">
                    {isPractising ? (
                      <MiniQuiz
                        key={practising.run}
                        items={itemsFor([lp])}
                        onComplete={(results) => {
                          recordMastery(saved.id, results);
                          noteStudied([saved.id]);
                        }}
                        onClose={() => setPractising(null)}
                        resultActions={
                          <button
                            onClick={() => setPractising({ pointId: lp.id, run: Date.now() })}
                            className="flex items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-sm font-medium text-accent-ink transition hover:opacity-90"
                          >
                            <RotateCcw className="size-4" /> Try again
                          </button>
                        }
                      />
                    ) : (
                      <button
                        onClick={() => setPractising({ pointId: lp.id, run: Date.now() })}
                        className="flex items-center gap-2 rounded-lg bg-accent px-4 py-2.5 text-sm font-medium text-accent-ink transition hover:opacity-90"
                      >
                        <Play className="size-4" /> Practise this point ({lp.miniQuiz.length}{" "}
                        {lp.miniQuiz.length === 1 ? "question" : "questions"})
                      </button>
                    )}
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
