"use client";

import { BookOpen, Layers, ListChecks, LoaderCircle, ShieldCheck, Target } from "lucide-react";
import type { KitPreview } from "@/lib/kit-preview";
import { SummaryTab } from "./SummaryTab";
import { FormattedText } from "./FormattedText";

/** One part of the kit in the progress row: done, being written, or waiting. */
function Part({
  icon: Icon,
  label,
  state,
}: {
  icon: typeof BookOpen;
  label: string;
  state: "done" | "writing" | "waiting";
}) {
  return (
    <span
      className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition ${
        state === "done"
          ? "border-good/40 bg-good-soft text-ink"
          : state === "writing"
            ? "border-accent/40 bg-accent-soft text-ink"
            : "border-line text-muted"
      }`}
    >
      {state === "writing" ? (
        <LoaderCircle className="size-3.5 animate-spin text-accent" />
      ) : (
        <Icon className={`size-3.5 ${state === "done" ? "text-good" : ""}`} />
      )}
      {label}
    </span>
  );
}

/** The kit while it's still being written: the summary fills in live, then practice items are counted. */
export function KitDraft({ preview }: { preview: KitPreview }) {
  const { title, summary, phase, counts } = preview;
  const checking = phase === "checking";
  const practice = phase === "practice" || checking;
  const status = checking
    ? "Checking every answer against your notes..."
    : practice
      ? "Summary done. Writing flashcards and exam questions..."
      : "Writing your summary...";
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

  return (
    <section className="rounded-2xl border border-line bg-surface" aria-busy="true">
      <div className="border-b border-line px-5 pt-5 pb-4 sm:px-7">
        <p role="status" aria-live="polite" className="flex items-center gap-2 text-xs text-muted">
          <LoaderCircle className="size-3.5 animate-spin text-accent" /> {status}
        </p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">
          {title ? <FormattedText text={title} /> : <span className="skeleton inline-block h-7 w-2/3 align-middle" />}
        </h1>
        <div className="mt-4 flex flex-wrap gap-2">
          <Part icon={BookOpen} label="Summary" state={practice ? "done" : "writing"} />
          <Part
            icon={Layers}
            label={counts.flashcards ? plural(counts.flashcards, "flashcard") : "Flashcards"}
            state={!practice ? "waiting" : counts.quiz || counts.learningPoints ? "done" : "writing"}
          />
          <Part
            icon={ListChecks}
            label={counts.quiz ? plural(counts.quiz, "exam question") : "Exam"}
            state={!practice || !counts.quiz ? "waiting" : counts.learningPoints ? "done" : "writing"}
          />
          <Part
            icon={Target}
            label={counts.learningPoints ? plural(counts.learningPoints, "mastery point") : "Mastery points"}
            state={checking ? "done" : counts.learningPoints ? "writing" : "waiting"}
          />
          <Part icon={ShieldCheck} label="Answer check" state={checking ? "writing" : "waiting"} />
        </div>
      </div>
      <div className="p-5 sm:p-7">
        <SummaryTab summary={summary} draft />
        {!summary.tldr && summary.sections.length === 0 && (
          <div className="space-y-3">
            <div className="skeleton h-4 w-full" />
            <div className="skeleton h-4 w-11/12" />
            <div className="skeleton h-4 w-4/5" />
          </div>
        )}
      </div>
    </section>
  );
}
