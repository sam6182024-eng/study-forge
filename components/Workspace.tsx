"use client";

import { useState } from "react";
import { BookOpen, Layers, ListChecks, RotateCcw } from "lucide-react";
import { quizPercent, type SavedKit } from "@/lib/store";
import { SummaryTab } from "./SummaryTab";
import { FlashcardsTab } from "./FlashcardsTab";
import { QuizTab } from "./QuizTab";
import { ReviewTab } from "./ReviewTab";

const TABS = [
  { id: "summary", label: "Summary", icon: BookOpen },
  { id: "flashcards", label: "Flashcards", icon: Layers },
  { id: "quiz", label: "Quiz", icon: ListChecks },
  { id: "review", label: "Review", icon: RotateCcw },
] as const;

type TabId = (typeof TABS)[number]["id"];

export function Workspace({ saved }: { saved: SavedKit }) {
  const [tab, setTab] = useState<TabId>("summary");
  const { kit } = saved;
  const percent = quizPercent(saved.quizResult);
  const missed = new Set(saved.quizResult?.missedIds ?? []);
  const reviewCount =
    kit.flashcards.filter((card) => saved.review.includes(card.id)).length +
    kit.quiz.filter((question) => missed.has(question.id)).length;

  return (
    <section className="rounded-2xl border border-line bg-surface">
      <div className="border-b border-line px-5 pt-5 sm:px-7">
        <p className="truncate text-xs text-muted">
          From {saved.sourceNames.join(", ")} ·{" "}
          {new Date(saved.createdAt).toLocaleString(undefined, {
            dateStyle: "medium",
            timeStyle: "short",
          })}
          {percent != null && <span className="tabular-nums"> · Last exam {percent}%</span>}
        </p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">{kit.title}</h1>
        <div role="tablist" className="mt-5 flex gap-1">
          {TABS.map(({ id, label, icon: Icon }) => {
            const count =
              id === "flashcards"
                ? kit.flashcards.length
                : id === "quiz"
                  ? kit.quiz.length
                  : id === "review"
                    ? reviewCount
                    : null;
            return (
              <button
                key={id}
                role="tab"
                aria-selected={tab === id}
                onClick={() => setTab(id)}
                className={`-mb-px flex items-center gap-2 border-b-2 px-3 pb-3 text-sm transition ${
                  tab === id
                    ? "border-accent font-medium text-ink"
                    : "border-transparent text-muted hover:text-ink"
                }`}
              >
                <Icon className="size-4" />
                {label}
                {count !== null && (
                  <span className="rounded-full bg-surface-2 px-1.5 text-xs text-muted">{count}</span>
                )}
              </button>
            );
          })}
        </div>
      </div>
      <div role="tabpanel" className="p-5 sm:p-7">
        {tab === "summary" && <SummaryTab summary={kit.summary} />}
        {tab === "flashcards" && (
          <FlashcardsTab kitId={saved.id} cards={kit.flashcards} review={saved.review} />
        )}
        {tab === "quiz" && <QuizTab kitId={saved.id} questions={kit.quiz} />}
        {tab === "review" && <ReviewTab saved={saved} />}
      </div>
    </section>
  );
}

export function WorkspaceSkeleton() {
  return (
    <section className="rounded-2xl border border-line bg-surface p-5 sm:p-7" aria-busy="true">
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
      <p className="mt-6 text-center text-sm text-muted">
        Reading your material and writing summary, flashcards and exam…
      </p>
    </section>
  );
}
