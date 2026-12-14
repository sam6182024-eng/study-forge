"use client";

import { useState } from "react";
import { BookOpen, Layers, ListChecks, LoaderCircle, MessageCircleQuestion, RotateCcw, Target } from "lucide-react";
import { examHistory, masteryStatus, quizPercent, type SavedKit } from "@/lib/store";
import { weakTopics } from "@/lib/insights";
import { daysBetween, dueCards, useToday } from "@/lib/srs";
import { untilText } from "@/lib/exam-plan";
import { SummaryTab } from "./SummaryTab";
import { FlashcardsTab } from "./FlashcardsTab";
import { QuizTab } from "./QuizTab";
import { ReviewTab } from "./ReviewTab";
import { MasteryTab } from "./MasteryTab";
import { ExportButtons } from "./ExportButtons";
import { FormattedText } from "./FormattedText";
import { AskPanel, useAsk, type AskOptions } from "./AskPanel";
import type { QuizQuestion, SummarySection } from "@/lib/schema";
import { LOCALE } from "@/lib/locale";

const TABS = [
  { id: "summary", label: "Summary", short: "Summary", icon: BookOpen },
  { id: "flashcards", label: "Flashcards", short: "Cards", icon: Layers },
  { id: "quiz", label: "Quiz", short: "Quiz", icon: ListChecks },
  { id: "ask", label: "Ask", short: "Ask", icon: MessageCircleQuestion },
  { id: "mastery", label: "Mastery", short: "Mastery", icon: Target },
  { id: "review", label: "Review", short: "Review", icon: RotateCcw },
] as const;

export type TabId = (typeof TABS)[number]["id"];

export function Workspace({ saved, initialTab = "summary" }: { saved: SavedKit; initialTab?: TabId }) {
  const [tab, setTab] = useState<TabId>(initialTab);
  const asker = useAsk(saved);

  /** Opens the Ask tab and asks straight away. */
  function explain(question: string, options: AskOptions) {
    setTab("ask");
    void asker.ask(question, options);
  }
  const explainSection = (section: SummarySection) =>
    explain(`Explain "${section.heading}" more simply, with an example from my notes.`, {
      about: section.heading,
      focus: [section.heading, ...section.bullets.map((b) => `- ${b}`), section.processFlow].filter(Boolean).join("\n"),
    });
  const explainQuestion = (q: QuizQuestion, picked: number | undefined) => {
    const right = q.options[q.correctIndex];
    const wrong = picked !== undefined && picked !== q.correctIndex ? q.options[picked] : undefined;
    explain(
      wrong
        ? `I answered "${wrong}" but the right answer is "${right}". Explain why, using my notes.`
        : `Explain why "${right}" is the right answer, using my notes.`,
      {
        about: q.question,
        focus: [q.question, ...q.options.map((o, i) => `${"ABCDEF"[i]}. ${o}`), `Answer: ${right}`, q.explanation].join("\n"),
      },
    );
  };
  const { kit } = saved;
  const today = useToday();
  const dueCount = dueCards(kit.flashcards, saved.srs, today, saved.exam?.date).length;
  const exam = today && saved.exam && saved.exam.date >= today ? saved.exam : null;
  const percent = quizPercent(saved.quizResult);
  const missed = new Set(saved.quizResult?.missedIds ?? []);
  const reviewCount =
    kit.flashcards.filter((card) => saved.review.includes(card.id)).length +
    kit.quiz.filter((question) => missed.has(question.id)).length;
  const masteredCount = kit.learningPoints.filter(
    (lp) => masteryStatus(saved.mastery?.[lp.id]) === "mastered",
  ).length;

  return (
    <section className="rounded-2xl border border-line bg-surface print:rounded-none print:border-0 print:bg-transparent">
      <div className="border-b border-line px-5 pt-5 sm:px-7 print:border-0 print:p-0">
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
          <div className="min-w-0 flex-1 basis-64">
            <p className="truncate text-xs text-muted">
              From {saved.sourceNames.join(", ")} ·{" "}
              {new Date(saved.createdAt).toLocaleString(LOCALE, {
                day: "numeric",
                month: "short",
                year: "numeric",
                hour: "numeric",
                minute: "2-digit",
                hour12: true,
              })}
              {percent != null && <span className="tabular-nums"> · Last exam {percent}%</span>}
              {exam && (
                <span className="text-ink">
                  {" "}
                  · {exam.name} {untilText(daysBetween(today, exam.date))}
                </span>
              )}
            </p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight print:mt-0 print:text-[15pt]"><FormattedText text={kit.title} /></h1>
          </div>
          <div className="print:hidden">
            <ExportButtons saved={saved} />
          </div>
        </div>
        <div
          role="tablist"
          className="-mx-2 mt-4 -mb-px grid grid-cols-6 sm:mx-[-0.25rem] sm:mt-5 sm:flex sm:gap-1 sm:overflow-x-auto sm:px-1 sm:pb-px print:hidden"
        >
          {TABS.map(({ id, label, short, icon: Icon }) => {
            const count =
              id === "flashcards"
                ? dueCount > 0
                  ? `${dueCount} due`
                  : kit.flashcards.length
                : id === "quiz"
                  ? kit.quiz.length
                  : id === "ask"
                    ? asker.pending?.busy
                      ? "..."
                      : saved.answers?.length || null
                  : id === "review"
                    ? reviewCount
                    : id === "mastery" && kit.learningPoints.length > 0
                      ? `${masteredCount}/${kit.learningPoints.length}`
                      : null;
            // On phones there's no room for counts: a dot marks tabs with something waiting.
            const waiting = (id === "flashcards" && dueCount > 0) || (id === "review" && reviewCount > 0);
            return (
              <button
                key={id}
                id={`kit-tab-${id}`}
                role="tab"
                aria-selected={tab === id}
                aria-controls={tab === id ? "kit-panel" : undefined}
                onClick={() => setTab(id)}
                className={`-mb-px flex min-w-0 shrink-0 flex-col items-center gap-1 border-b-2 px-0.5 pt-1 pb-2 text-[11px] whitespace-nowrap transition sm:flex-row sm:gap-2 sm:px-3 sm:pt-0 sm:pb-3 sm:text-sm ${
                  tab === id
                    ? "border-accent font-medium text-ink"
                    : "border-transparent text-muted hover:text-ink"
                }`}
              >
                <span className="relative">
                  <Icon className="size-5 sm:size-4" />
                  {waiting && <span className="absolute -top-0.5 -right-1 size-2 rounded-full bg-accent sm:hidden" />}
                </span>
                <span className="max-[339px]:sr-only sm:hidden">{short}</span>
                <span className="hidden sm:inline">{label}</span>
                {count !== null && (
                  <>
                    {/* Phones have no room for the count chip; screen readers still hear it. */}
                    <span className="sr-only sm:hidden"> {count}</span>
                    <span className="hidden rounded-full bg-surface-2 px-1.5 text-xs text-muted sm:inline">{count}</span>
                  </>
                )}
              </button>
            );
          })}
        </div>
      </div>
      <div role="tabpanel" id="kit-panel" aria-labelledby={`kit-tab-${tab}`} className="p-5 sm:p-7 print:p-0 print:pt-2">
        {tab === "summary" && <SummaryTab summary={kit.summary} onExplain={explainSection} />}
        {tab === "flashcards" && (
          <FlashcardsTab saved={saved} />
        )}
        {tab === "quiz" && <QuizTab
            key={saved.id}
            kitId={saved.id}
            kitTitle={kit.title}
            questions={kit.quiz}
            progress={{ attempts: examHistory(saved.quizResult), weak: weakTopics(saved) }}
            onExplain={explainQuestion}
          />}
        {tab === "ask" && <AskPanel saved={saved} asker={asker} />}
        {tab === "mastery" && <MasteryTab saved={saved} />}
        {tab === "review" && <ReviewTab saved={saved} />}
      </div>
    </section>
  );
}

export const LOADING_STEPS = [
  "Reading your notes...",
  "Analyzing with AI...",
  "Generating summary, flashcards, and quizzes...",
] as const;

export type UploadProgress = { sent: number; total: number };

function mb(bytes: number) {
  return (bytes / 1024 / 1024).toFixed(1);
}

export function WorkspaceSkeleton({
  message,
  upload,
}: {
  message: string;
  upload?: UploadProgress | null;
}) {
  const step = Math.max(0, LOADING_STEPS.indexOf(message as (typeof LOADING_STEPS)[number]));
  const pct = upload && upload.total > 0 ? Math.min(100, (upload.sent / upload.total) * 100) : 0;

  return (
    <section className="rounded-2xl border border-line bg-surface p-5 sm:p-7" aria-busy="true">
      <div className="mb-8 flex flex-col items-center rounded-xl border border-line bg-bg/50 px-4 py-6 text-center">
        <span className="relative grid size-12 place-items-center">
          <span className="absolute inset-0 animate-ping rounded-full bg-accent/20 [animation-duration:1.8s]" />
          <span className="absolute inset-1 animate-pulse rounded-full bg-accent-soft" />
          <LoaderCircle className="relative size-6 animate-spin text-accent" />
        </span>
        <p
          key={message}
          role="status"
          aria-live="polite"
          className="fade-in mt-4 text-sm font-medium"
        >
          {message}
        </p>
        {step === 0 && upload && (
          <div className="mt-3 w-full max-w-xs">
            <div className="h-1.5 overflow-hidden rounded-full bg-surface-2">
              <div
                className="h-full rounded-full bg-accent transition-[width] duration-200"
                style={{ width: `${pct}%` }}
              />
            </div>
            <p className="mt-1.5 text-xs tabular-nums text-muted">
              {Math.round(pct)}% · {mb(upload.sent)} of {mb(upload.total)} MB
            </p>
          </div>
        )}
        <ol className="mt-4 flex items-center gap-2" aria-label="Progress">
          {LOADING_STEPS.map((label, i) => (
            <li key={label} className="flex items-center gap-2">
              <span
                title={label}
                className={`block h-1.5 rounded-full transition-all duration-500 ${
                  i < step
                    ? "w-8 bg-accent"
                    : i === step
                      ? "w-8 animate-pulse bg-accent/70"
                      : "w-8 bg-surface-2"
                }`}
              />
              <span className="sr-only">
                {label} {i < step ? "(done)" : i === step ? "(in progress)" : ""}
              </span>
            </li>
          ))}
        </ol>
        <p className="mt-3 text-xs text-muted">
          Step {step + 1} of {LOADING_STEPS.length}
        </p>
      </div>
      <div className="skeleton h-3 w-40" />
      <div className="skeleton mt-3 h-7 w-2/3" />
      <div className="mt-6 flex gap-4">
        <div className="skeleton h-5 w-24" />
        <div className="skeleton h-5 w-24" />
        <div className="skeleton h-5 w-20" />
      </div>
      <div className="mt-8 space-y-3">
        <div className="skeleton h-4 w-full" />
        <div className="skeleton h-4 w-11/12" />
        <div className="skeleton h-4 w-4/5" />
        <div className="skeleton h-4 w-3/5" />
      </div>
      <div className="mt-8 grid gap-3 sm:grid-cols-2">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="skeleton h-24" />
        ))}
      </div>
    </section>
  );
}
