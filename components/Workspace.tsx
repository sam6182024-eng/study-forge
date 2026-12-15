"use client";

import { useRef, useState } from "react";
import {
  ArrowRight,
  BookOpen,
  CalendarCheck,
  FlaskConical,
  Layers,
  ListChecks,
  LoaderCircle,
  MessageCircleQuestion,
  MessageSquareWarning,
  RotateCcw,
  Sparkles,
  Target,
  X,
} from "lucide-react";
import { examHistory, masteryStatus, quizPercent, useHistory, type SavedKit } from "@/lib/store";
import { SAMPLE_SOURCE } from "@/lib/sample-kit";
import { ExamDialog } from "./ExamPlanner";
import { CREATE_LABEL } from "./InputCard";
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
  { id: "quiz", label: "Practice exam", short: "Exam", icon: ListChecks },
  { id: "ask", label: "Ask", short: "Ask", icon: MessageCircleQuestion },
  { id: "mastery", label: "Mastery", short: "Mastery", icon: Target },
  { id: "review", label: "Review", short: "Review", icon: RotateCcw },
] as const;

export type TabId = (typeof TABS)[number]["id"];

export function Workspace({
  saved,
  initialTab = "summary",
  onCreate,
  fresh = false,
  onFreshDone,
}: {
  saved: SavedKit;
  initialTab?: TabId;
  /** Back to the upload card, from the sample kit's banner. */
  onCreate?: () => void;
  /** The kit was just made: show what to do first, until the student starts or closes it. */
  fresh?: boolean;
  onFreshDone?: () => void;
}) {
  const [tab, setTab] = useState<TabId>(initialTab);
  const [planning, setPlanning] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const tabsRef = useRef<HTMLDivElement>(null);

  /**
   * Switches tab and brings its start into view, just under the pinned header and tab bar.
   * Phones always scroll there (the kit's header would otherwise push the cards and questions
   * below the fold); wider screens only when the start has scrolled out of sight.
   */
  function chooseTab(id: TabId) {
    if (fresh) onFreshDone?.();
    setTab(id);
    requestAnimationFrame(() => {
      const panel = panelRef.current;
      const tabs = tabsRef.current;
      if (!panel || !tabs) return;
      const target = 64 + tabs.offsetHeight; // header (h-16) + tab bar
      const offset = panel.getBoundingClientRect().top - target;
      if (window.innerWidth < 640 ? Math.abs(offset) > 2 : offset < -2) window.scrollBy({ top: offset });
    });
  }
  const history = useHistory();
  const asker = useAsk(saved);

  /** Opens the Ask tab and asks straight away. */
  function explain(question: string, options: AskOptions) {
    chooseTab("ask");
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
      <div className="px-5 pt-5 sm:px-7 print:p-0">
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
          <div className="min-w-0 flex-1 basis-64">
            <p className="line-clamp-2 text-xs leading-5 text-muted [overflow-wrap:anywhere]">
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
            <ExportButtons
              saved={saved}
              onPrint={() => {
                chooseTab("summary");
                // Print once the summary has rendered.
                setTimeout(() => window.print(), 400);
              }}
            />
          </div>
        </div>
        {fresh && (
          <NextStepCard
            unchecked={Boolean(saved.unchecked)}
            hasCards={kit.flashcards.length > 0}
            hasExam={kit.quiz.length > 0}
            onCards={() => chooseTab("flashcards")}
            onExam={() => chooseTab("quiz")}
            onClose={() => onFreshDone?.()}
          />
        )}
        {saved.unchecked && !fresh && (
          <div className="mt-4 flex items-start gap-3 rounded-xl border border-warn/40 bg-warn-soft px-4 py-3 text-sm print:hidden">
            <MessageSquareWarning className="mt-0.5 size-4 shrink-0 text-warn" aria-hidden />
            <p className="min-w-0">
              <span className="font-medium">These answers weren&apos;t double-checked.</span>{" "}
              <span className="text-muted">
                The answer checker was too busy when this kit was made, so an exam or mastery answer could be wrong. If one
                looks wrong, tap Report a problem under it.
              </span>
            </p>
          </div>
        )}
        {saved.sourceNames.includes(SAMPLE_SOURCE) && onCreate ? (
          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl border border-accent/30 bg-accent-soft/50 px-4 py-3 print:hidden">
            <FlaskConical className="size-5 shrink-0 text-accent" aria-hidden />
            <p className="min-w-0 flex-1 basis-56 text-sm">
              <span className="font-medium">This is the sample kit.</span>{" "}
              <span className="text-muted">Make one just like it from your own notes in about a minute.</span>
            </p>
            <button
              type="button"
              onClick={onCreate}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-accent px-3.5 text-sm font-medium text-accent-ink shadow-card transition hover:opacity-90"
            >
              {CREATE_LABEL} <ArrowRight className="size-4" aria-hidden />
            </button>
          </div>
        ) : (
          !saved.exam &&
          !fresh &&
          today && (
            <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm print:hidden">
              <CalendarCheck className="size-4 shrink-0 text-accent" aria-hidden />
              <span className="text-muted">Got a test coming up? Add its date and StudyForge plans each day until then.</span>
              <button
                type="button"
                onClick={() => setPlanning(true)}
                className="-my-2 py-2 font-medium text-accent underline-offset-4 hover:underline"
              >
                Plan a test
              </button>
              <ExamDialog
                open={planning}
                onClose={() => setPlanning(false)}
                editing={null}
                history={history}
                today={today}
                preselect={saved.id}
              />
            </div>
          )
        )}
      </div>
      {/* Pinned under the site header while the kit scrolls, so every tool is one tap away. The tabs
          follow the bar's own width, not the screen's: beside the upload card on a laptop the bar is as
          narrow as on a tablet, and all six only fit in the compact layout (icon over a short name). */}
      <div ref={tabsRef} className="@container sticky top-16 z-20 mt-2 border-b border-line bg-surface px-5 sm:mt-3 sm:px-7 print:hidden">
        <div
          role="tablist"
          aria-label="Study tools"
          className="-mx-2 -mb-px grid grid-cols-6 [scrollbar-width:thin] @3xl:mx-[-0.25rem] @3xl:flex @3xl:gap-0.5 @3xl:overflow-x-auto @3xl:px-1 @3xl:pb-px"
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
                tabIndex={tab === id ? 0 : -1}
                onClick={() => chooseTab(id)}
                onKeyDown={(e) => {
                  // Arrow keys move between tabs, as in any tab list.
                  const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
                  if (!step) return;
                  e.preventDefault();
                  e.stopPropagation(); // the flashcards' own arrow keys
                  const i = TABS.findIndex((t) => t.id === tab);
                  const next = TABS[(i + step + TABS.length) % TABS.length].id;
                  chooseTab(next);
                  document.getElementById(`kit-tab-${next}`)?.focus();
                }}
                className={`-mb-px flex min-w-0 shrink-0 flex-col items-center gap-1 border-b-2 px-0.5 pt-2 pb-2 text-[11px] whitespace-nowrap transition @xl:text-xs @3xl:flex-row @3xl:gap-1.5 @3xl:px-2.5 @3xl:pt-3 @3xl:pb-3 @3xl:text-sm ${
                  tab === id
                    ? "border-accent font-medium text-ink"
                    : "border-transparent text-muted hover:text-ink"
                }`}
              >
                <span className="relative">
                  <Icon className="size-5 @3xl:size-4" />
                  {waiting && <span className="absolute -top-0.5 -right-1 size-2 rounded-full bg-accent @3xl:hidden" />}
                </span>
                <span className="max-[339px]:sr-only @3xl:hidden">{short}</span>
                <span className="hidden @3xl:inline">{label}</span>
                {count !== null && (
                  <>
                    {/* Phones have no room for the count chip; screen readers still hear it. */}
                    <span className="sr-only @3xl:hidden"> {count}</span>
                    <span className="hidden rounded-full bg-surface-2 px-1.5 text-xs text-muted @3xl:inline">{count}</span>
                  </>
                )}
              </button>
            );
          })}
        </div>
      </div>
      <div
        ref={panelRef}
        role="tabpanel"
        id="kit-panel"
        aria-labelledby={`kit-tab-${tab}`}
        className="p-5 sm:p-7 print:p-0 print:pt-2"
      >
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
        {tab === "review" && <ReviewTab saved={saved} onExplain={explainQuestion} onGoTo={chooseTab} />}
      </div>
    </section>
  );
}

export const LOADING_STEPS = [
  "Reading your notes...",
  "Finding the key ideas...",
  "Writing your summary, flashcards and exam...",
] as const;

export type UploadProgress = { sent: number; total: number };

function mb(bytes: number) {
  return (bytes / 1024 / 1024).toFixed(1);
}

/**
 * Shown once on a kit the student has just made, in place of the "kit ready" toast (which covered
 * the summary on phones): it says the kit is saved and offers a first step. Starting either one,
 * changing tab or closing it puts the kit back to normal.
 */
function NextStepCard({
  unchecked,
  hasCards,
  hasExam,
  onCards,
  onExam,
  onClose,
}: {
  unchecked: boolean;
  hasCards: boolean;
  hasExam: boolean;
  onCards: () => void;
  onExam: () => void;
  onClose: () => void;
}) {
  return (
    <div
      role="status"
      className={`mt-4 rounded-xl border px-4 py-3 print:hidden ${unchecked ? "border-warn/40 bg-warn-soft" : "border-accent/30 bg-accent-soft/50"}`}
    >
      <div className="flex items-start gap-3">
        {unchecked ? (
          <MessageSquareWarning className="mt-0.5 size-4 shrink-0 text-warn" aria-hidden />
        ) : (
          <Sparkles className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden />
        )}
        <div className="min-w-0 flex-1 text-sm">
          <p className="font-medium">
            {unchecked ? "Your kit is ready, but its answers weren't double-checked." : "Your kit is ready."}
          </p>
          <p className="mt-0.5 text-muted">
            {unchecked
              ? "The answer checker was too busy, so an exam or mastery answer could be wrong. If one looks wrong, tap Report a problem under it. "
              : ""}
            It&apos;s saved in this browser, under History.{hasCards || hasExam ? " A good first step:" : ""}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="-m-1.5 grid size-9 shrink-0 place-items-center rounded-lg text-muted hover:bg-surface-2 hover:text-ink"
        >
          <X className="size-4" />
        </button>
      </div>
      {(hasCards || hasExam) && (
        <div className="mt-3 flex flex-wrap gap-2 sm:ps-7">
          {hasCards && (
            <button
              type="button"
              onClick={onCards}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-accent px-3.5 text-sm font-medium text-accent-ink transition hover:opacity-90"
            >
              <Layers className="size-4" aria-hidden /> Review flashcards
            </button>
          )}
          {hasExam && (
            <button
              type="button"
              onClick={onExam}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-line bg-surface px-3.5 text-sm transition hover:bg-surface-2"
            >
              <ListChecks className="size-4" aria-hidden /> Take a practice exam
            </button>
          )}
        </div>
      )}
    </div>
  );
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
