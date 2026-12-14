"use client";

import { CalendarCheck, Flame, Layers, ListChecks } from "lucide-react";
import { useStudyDays, type SavedKit } from "@/lib/store";
import { daysBetween, describeDays, isMastered, nextDueDay, useToday } from "@/lib/srs";
import { SAMPLE_SOURCE } from "@/lib/sample-kit";
import { cardCounts, examScores, studyStreak, weakTopics } from "@/lib/insights";
import { FormattedText } from "./FormattedText";
import { TrendNote } from "./ExamProgress";
import { ReminderToggle } from "./ReminderToggle";
import { ExamPlans } from "./ExamPlanner";
import type { TabId } from "./Workspace";

const SHOWN = 5;

function StreakBadge({ streak, studiedToday }: { streak: number; studiedToday: boolean }) {
  const label =
    streak === 0
      ? "Start a streak today"
      : studiedToday
        ? `${streak}-day streak`
        : `${streak}-day streak · study today to keep it`;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs ${
        studiedToday ? "border-warn/40 bg-warn-soft text-ink" : "border-line text-muted"
      }`}
    >
      <Flame className={`size-3.5 ${streak > 0 ? "text-warn" : ""}`} /> {label}
    </span>
  );
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** Home screen for returning students: what's due today, streak, and weak topics per kit. */
export function TodayPanel({
  history,
  onOpen,
  onMock,
  onTrySample,
}: {
  history: SavedKit[];
  onOpen: (id: string, tab: TabId) => void;
  onMock: (examKey: string) => void;
  onTrySample: () => void;
}) {
  const today = useToday();
  const { streak, studiedToday } = studyStreak(useStudyDays(), today);

  const kits = history.map((saved) => {
    const { due, fresh } = cardCounts(saved, today);
    const cards = saved.kit.flashcards;
    const learned = cards.filter((c) => isMastered(c.id, saved.srs, saved.review)).length;
    return { saved, due, fresh, learned, scores: examScores(saved), weak: weakTopics(saved, 2) };
  });
  // Kits planned for an upcoming test show under it instead.
  const todo = kits
    .filter((k) => !(k.saved.exam && today && k.saved.exam.date >= today))
    .filter((k) => k.due + k.fresh > 0 || k.weak.length > 0)
    .sort((a, b) => b.due - a.due || b.weak.length - a.weak.length || b.fresh - a.fresh);
  const totalDue = kits.reduce((n, k) => n + k.due, 0);
  const totalFresh = kits.reduce((n, k) => n + k.fresh, 0);

  let nextDue: string | null = null;
  for (const { saved } of kits) {
    const day = nextDueDay(saved.kit.flashcards, saved.srs, today, saved.exam?.date);
    if (day && (!nextDue || day < nextDue)) nextDue = day;
  }

  const headline =
    totalDue + totalFresh === 0
      ? `All caught up.${nextDue ? ` Your next cards are due ${describeDays(daysBetween(today, nextDue))}.` : ""}`
      : [totalDue && `${plural(totalDue, "card")} to review`, totalFresh && `${totalFresh} new`]
          .filter(Boolean)
          .join(" and ") + ` across ${plural(kits.filter((k) => k.due + k.fresh > 0).length, "kit")}`;

  return (
    <section className="rounded-2xl border border-line bg-surface p-5 sm:p-7">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-semibold">
            <CalendarCheck className="size-5 text-accent" /> Today&apos;s study
          </h2>
          <p className="mt-1 text-sm text-muted">{today ? headline : " "}</p>
        </div>
        {today && <StreakBadge streak={streak} studiedToday={studiedToday} />}
      </div>

      <ExamPlans history={history} onOpen={onOpen} onMock={onMock} />

      {todo.length > 0 && (
        <ul className="mt-5 divide-y divide-line rounded-xl border border-line">
          {todo.slice(0, SHOWN).map(({ saved, due, fresh, learned, scores, weak }) => (
            <li key={saved.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 p-4">
              <div className="min-w-0 flex-1 basis-64">
                <button
                  onClick={() => onOpen(saved.id, "summary")}
                  className="block max-w-full truncate text-start font-medium underline-offset-4 hover:text-accent hover:underline"
                >
                  <FormattedText text={saved.kit.title} />
                </button>
                <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
                  {due + fresh > 0 && (
                    <span className="tabular-nums">
                      {[due && `${due} due`, fresh && `${fresh} new`].filter(Boolean).join(" · ")}
                    </span>
                  )}
                  {scores.length > 0 && (
                    <span className="tabular-nums">Last exam {scores[scores.length - 1]}%</span>
                  )}
                  <TrendNote scores={scores} />
                </p>
                {saved.kit.flashcards.length > 0 && (
                  <div className="mt-2 flex items-center gap-2 text-xs text-muted">
                    <div
                      role="progressbar"
                      aria-label="Flashcards mastered"
                      aria-valuemin={0}
                      aria-valuemax={saved.kit.flashcards.length}
                      aria-valuenow={learned}
                      className="h-1.5 w-24 overflow-hidden rounded-full bg-surface-2"
                    >
                      <div
                        className="h-full rounded-full bg-good transition-all duration-500"
                        style={{ width: `${(learned / saved.kit.flashcards.length) * 100}%` }}
                      />
                    </div>
                    <span className="tabular-nums">
                      {learned}/{saved.kit.flashcards.length} cards mastered
                    </span>
                  </div>
                )}
                {weak.length > 0 && (
                  <p className="mt-1.5 truncate text-xs">
                    <span className="text-muted">Weak: </span>
                    {weak.map((w, i) => (
                      <span key={w.name}>
                        {i > 0 && ", "}
                        <FormattedText text={w.name} /> <span className="text-muted tabular-nums">({w.percent}%)</span>
                      </span>
                    ))}
                  </p>
                )}
              </div>
              <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:shrink-0">
                {due + fresh > 0 && (
                  <button
                    onClick={() => onOpen(saved.id, "flashcards")}
                    className="flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg [&_svg]:shrink-0 bg-accent px-2 py-2 text-sm font-medium sm:px-3 text-accent-ink transition hover:opacity-90"
                  >
                    <Layers className="size-4" /> Review cards
                  </button>
                )}
                <button
                  onClick={() => onOpen(saved.id, "quiz")}
                  className="flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg [&_svg]:shrink-0 only:col-span-2 border border-line bg-surface px-2 py-2 sm:px-3 text-sm transition hover:bg-surface-2"
                >
                  <ListChecks className="size-4" /> {scores.length > 0 ? "Practice exam" : "Take exam"}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {todo.length > SHOWN && (
        <p className="mt-2 text-xs text-muted">
          And {plural(todo.length - SHOWN, "more kit")} with cards due: open them from History.
        </p>
      )}

      <ReminderToggle history={history} />

      <p className="mt-5 text-xs text-muted">
        New notes? Add them <span className="lg:hidden">below</span><span className="max-lg:hidden">on the left</span>.
        {!history.some((k) => k.sourceNames.includes(SAMPLE_SOURCE)) && (
          <>
            {" "}
            <button onClick={onTrySample} className="-my-2 py-2 text-accent underline underline-offset-2 hover:opacity-80">
              Or explore the sample kit
            </button>
          </>
        )}
      </p>
    </section>
  );
}
