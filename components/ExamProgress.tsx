"use client";

import { CircleAlert, TrendingDown, TrendingUp } from "lucide-react";
import { MASTERY_THRESHOLD, type ExamAttempt, type TopicScore } from "@/lib/store";
import type { WeakTopic } from "@/lib/insights";
import { FormattedText } from "./FormattedText";
import { LOCALE } from "@/lib/locale";
import { clock, timingOf } from "@/lib/exam-timer";

const SHOWN = 8;

function percent(a: { correct: number; total: number }) {
  return a.total > 0 ? Math.round((a.correct / a.total) * 100) : 0;
}

/** ", timed: 12:34 of 20:00" for a timed exam; nothing for an untimed or older one. */
function timedNote(a: ExamAttempt) {
  const t = timingOf(a);
  return t.timeLimit ? `, timed: ${clock(t.timeUsed ?? 0)} of ${clock(t.timeLimit)}` : "";
}

/** "Up 12 points" / "Down 5 points" / "Same as last time", comparing the last two exams. */
export function TrendNote({ scores }: { scores: number[] }) {
  if (scores.length < 2) return null;
  const diff = scores[scores.length - 1] - scores[scores.length - 2];
  if (diff === 0) return <span className="text-xs text-muted">Same as last time</span>;
  const Icon = diff > 0 ? TrendingUp : TrendingDown;
  return (
    <span className="inline-flex items-center gap-1 text-xs text-muted">
      <Icon className={`size-3.5 ${diff > 0 ? "text-good" : "text-bad"}`} />
      {diff > 0 ? "Up" : "Down"} {Math.abs(diff)} points since last exam
    </span>
  );
}

/** Scores of the last few full exams as columns, with the mastery line marked. */
export function ExamHistoryChart({ attempts }: { attempts: ExamAttempt[] }) {
  const shown = attempts.slice(-SHOWN);
  if (shown.length === 0) return null;
  const scores = shown.map(percent);
  const date = (t: number) => new Date(t).toLocaleDateString(LOCALE, { month: "short", day: "numeric" });

  return (
    <figure className="text-start">
      <figcaption className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wider text-muted">
          Your exams{attempts.length > SHOWN ? ` (last ${SHOWN})` : ""}
        </span>
        <TrendNote scores={scores} />
      </figcaption>
      <div className="relative mt-3 h-28" aria-hidden>
        {/* Mastery line: 80% is where a topic counts as known. */}
        <div
          className="absolute inset-x-0 border-t border-dashed border-line"
          style={{ bottom: `${MASTERY_THRESHOLD}%` }}
        >
          <span className="absolute -top-2 right-0 bg-bg px-1 text-[10px] leading-none text-muted">
            {MASTERY_THRESHOLD}%
          </span>
        </div>
        <div className="absolute inset-0 flex items-end gap-1.5 pr-8">
          {shown.map((a, i) => {
            const last = i === shown.length - 1;
            return (
              <div
                key={a.takenAt}
                title={`${date(a.takenAt)}: ${scores[i]}% (${a.correct}/${a.total})${timedNote(a)}`}
                className="group relative flex h-full max-w-10 flex-1 items-end"
              >
                {last && (
                  <span
                    className="absolute inset-x-0 text-center text-xs font-semibold tabular-nums"
                    style={{ bottom: `calc(${Math.max(scores[i], 4)}% + 4px)` }}
                  >
                    {scores[i]}%
                  </span>
                )}
                <div
                  className={`w-full rounded-t-[4px] transition group-hover:opacity-100 ${
                    last ? "bg-accent" : "bg-accent/45"
                  }`}
                  style={{ height: `${Math.max(scores[i], 4)}%` }}
                />
              </div>
            );
          })}
        </div>
      </div>
      <table className="sr-only">
        <caption>Exam scores, oldest first</caption>
        <thead>
          <tr>
            <th>Date</th>
            <th>Score</th>
          </tr>
        </thead>
        <tbody>
          {shown.map((a, i) => (
            <tr key={a.takenAt}>
              <td>{date(a.takenAt)}</td>
              <td>
                {scores[i]}% ({a.correct} of {a.total}){timedNote(a)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}

/** Topics to work on, weakest first. */
export function WeakTopicList({ topics }: { topics: WeakTopic[] }) {
  if (topics.length === 0) return null;
  return (
    <div className="text-start">
      <p className="text-xs font-semibold uppercase tracking-wider text-muted">Focus on</p>
      <ul className="mt-2 space-y-1.5">
        {topics.map((t) => (
          <li key={t.name} className="flex items-center gap-2 text-sm">
            <CircleAlert className="size-4 shrink-0 text-warn" />
            <span className="min-w-0 flex-1 truncate">
              <FormattedText text={t.name} />
            </span>
            <span className="shrink-0 text-xs tabular-nums text-muted">
              {t.percent}% {t.source === "exam" ? "in exams" : "mastery quiz"}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** This exam's score per topic, weakest first, with the ones under 80% flagged. */
export function TopicBreakdown({
  topics,
  heading = "By topic",
}: {
  topics: Record<string, TopicScore>;
  heading?: string;
}) {
  const rows = Object.entries(topics)
    .map(([name, s]) => ({ name, ...s, pct: percent(s) }))
    .sort((a, b) => a.pct - b.pct || b.total - a.total);
  if (rows.length === 0) return null;
  return (
    <div className="mt-6 rounded-2xl border border-line bg-bg/50 p-5 text-start">
      <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">{heading}</h2>
      <ul className="mt-3 space-y-3">
        {rows.map((r) => {
          const weak = r.pct < MASTERY_THRESHOLD;
          return (
            <li key={r.name}>
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="min-w-0 truncate font-medium">
                  <FormattedText text={r.name} />
                </span>
                <span className="shrink-0 text-xs tabular-nums text-muted">
                  {weak && (
                    <span className="mr-2 inline-flex items-center gap-1 align-[-2px] text-ink" title="Review this">
                      <CircleAlert className="size-3.5 text-warn" aria-label="Review this" />{" "}
                      <span className="hidden sm:inline">Review this</span>
                    </span>
                  )}
                  {r.correct}/{r.total} · {r.pct}%
                </span>
              </div>
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-2">
                <div className="h-full rounded-full bg-accent" style={{ width: `${r.pct}%` }} />
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
