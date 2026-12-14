"use client";

import { useState } from "react";
import {
  ArrowRight,
  BookOpen,
  Check,
  Eye,
  EyeOff,
  Lightbulb,
  ListTree,
  MessageCircleQuestion,
  Printer,
  Shuffle,
  Sparkles,
  Tag,
} from "lucide-react";
import { KIT_STYLE_LABELS, type Summary, type SummarySection } from "@/lib/schema";
import { Paragraphs } from "./Paragraphs";
import { ClozeContext, FormattedText } from "./FormattedText";

function SectionTitle({ icon: Icon, children }: { icon: typeof BookOpen; children: React.ReactNode }) {
  return (
    <h2 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted print:text-[8pt] print:text-black">
      <Icon className="size-4 print:hidden" /> {children}
    </h2>
  );
}

/** "A → B → C" as step chips joined by arrows. */
function ProcessFlow({ flow }: { flow: string }) {
  const steps = flow.split(/\s*→\s*/).filter(Boolean);
  return (
    <ol aria-label="Process" className="mt-3 flex flex-wrap items-center gap-1.5 print:mt-1 print:gap-1">
      {steps.map((step, i) => (
        <li key={i} className="flex items-center gap-1.5 print:gap-1">
          <span
            className={`rounded-lg border px-2.5 py-1 text-sm leading-5 print:px-1.5 print:py-0 print:text-[8.5pt] ${
              i === steps.length - 1
                ? "border-good/40 bg-good-soft font-medium"
                : "border-accent/30 bg-accent-soft"
            }`}
          >
            <span className="sr-only">{i === steps.length - 1 ? "Result: " : `Step ${i + 1}: `}</span>
            <FormattedText text={step} />
          </span>
          {i < steps.length - 1 && <ArrowRight aria-hidden className="size-3.5 shrink-0 text-muted" />}
        </li>
      ))}
    </ol>
  );
}

/** `draft`: the summary is still being written, so the toolbar and footer are left out. */
export function SummaryTab({
  summary,
  draft = false,
  onExplain,
}: {
  summary: Summary;
  draft?: boolean;
  /** Shows an "Explain" button on each section (saved kits only). */
  onExplain?: (section: SummarySection) => void;
}) {
  const [hideTerms, setHideTerms] = useState(false);
  // Bumped each time Cloze mode turns on, so every term starts hidden again.
  const [round, setRound] = useState(0);
  const hasBold = [summary.tldr, ...summary.sections.flatMap((s) => s.bullets), ...summary.memoryTricks].some(
    (t) => t.includes("**"),
  );

  return (
    <ClozeContext value={{ hidden: hideTerms }}>
      <div key={round} className="summary-guide space-y-8 print:space-y-3">
        <div className={`flex flex-wrap items-center gap-2 print:hidden ${draft ? "hidden" : ""}`}>
          {summary.detailLevel && (
            <span className="rounded-full bg-surface-2 px-2.5 py-1 text-xs text-muted">
              {summary.detailLevel === "cram" ? "Cram (quick)" : "Standard (detailed)"}
            </span>
          )}
          {summary.styles?.map((style) => (
            <span key={style} className="rounded-full bg-surface-2 px-2.5 py-1 text-xs text-muted">
              {KIT_STYLE_LABELS[style]}
            </span>
          ))}
          {summary.focus && (
            <span className="max-w-full truncate rounded-full bg-surface-2 px-2.5 py-1 text-xs text-muted">
              Focus: {summary.focus}
            </span>
          )}
          <div className="ml-auto flex flex-wrap gap-2">
            {hasBold && (
              <button
                onClick={() => {
                  if (!hideTerms) setRound((r) => r + 1);
                  setHideTerms((h) => !h);
                }}
                aria-pressed={hideTerms}
                title="Blur every bold key term until you click it, to test yourself while reading"
                className={`flex items-center gap-1.5 rounded-lg border px-3 py-2 text-sm transition ${
                  hideTerms
                    ? "border-accent bg-accent-soft font-medium text-ink"
                    : "border-line bg-bg/60 text-muted hover:bg-surface-2 hover:text-ink"
                }`}
              >
                {hideTerms ? <Eye className="size-4" /> : <EyeOff className="size-4" />}
                {hideTerms ? "Show Key Terms" : "Hide Key Terms"}
              </button>
            )}
            <button
              onClick={() => window.print()}
              title="Print this summary or save it as a one-page PDF study guide"
              className="flex items-center gap-1.5 rounded-lg border border-line bg-bg/60 px-3 py-2 text-sm text-muted transition hover:bg-surface-2 hover:text-ink"
            >
              <Printer className="size-4" /> Print / Save PDF
            </button>
          </div>
        </div>
        {hideTerms && (
          <p className="-mt-5 text-xs text-muted print:hidden">
            Cloze mode: say each hidden term out loud, then click it to check.
          </p>
        )}

        {summary.tldr ? (
          <section className="rounded-xl border border-accent/30 bg-accent-soft/60 p-4 sm:p-5 print:rounded-none print:border-0 print:border-l-2 print:border-black print:bg-transparent print:p-0 print:pl-2">
            <SectionTitle icon={Sparkles}>The big picture</SectionTitle>
            <p className="mt-2 text-[16px] leading-7 print:mt-0.5 print:text-[9.5pt] print:leading-snug">
              <FormattedText text={summary.tldr} />
            </p>
          </section>
        ) : summary.overview ? (
          <section>
            <SectionTitle icon={BookOpen}>Overview</SectionTitle>
            <Paragraphs text={summary.overview} className="mt-3 space-y-3 text-[15px] leading-7 print:mt-1 print:space-y-1 print:text-[9pt] print:leading-snug" />
          </section>
        ) : null}

        {summary.sections.length > 0 && (
          <section>
            <SectionTitle icon={ListTree}>In depth</SectionTitle>
            <div className="mt-3 space-y-6 print:mt-1 print:columns-2 print:gap-5 print:space-y-0">
              {summary.sections.map(({ heading, bullets, processFlow }, i) => (
                <div key={i} className="border-l-2 border-accent/40 pl-4 print:mb-2 print:break-inside-avoid print:border-black/30 print:pl-2">
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="min-w-0 flex-1 font-semibold print:text-[9.5pt]">
                      <FormattedText text={heading} />
                    </h3>
                    {onExplain && !draft && (
                      <button
                        onClick={() => onExplain({ heading, bullets, processFlow })}
                        title="Ask StudyForge to explain this section more simply, using your notes"
                        className="-my-1 flex min-h-9 shrink-0 items-center gap-1 rounded-lg px-2.5 text-xs text-muted transition hover:bg-accent-soft hover:text-ink print:hidden"
                      >
                        <MessageCircleQuestion className="size-3.5" /> Explain
                      </button>
                    )}
                  </div>
                  <ul className="mt-2 space-y-1.5 print:mt-0.5 print:space-y-0">
                    {bullets.map((bullet, j) => (
                      <li key={j} className="flex gap-2.5 text-[15px] leading-7 text-ink/90 print:text-[8.5pt] print:leading-snug print:text-black">
                        <span className="mt-3 size-1.5 shrink-0 rounded-full bg-accent/70 print:mt-1.5 print:size-1 print:bg-black" />
                        <span className="min-w-0 flex-1">
                          <FormattedText text={bullet} />
                        </span>
                      </li>
                    ))}
                  </ul>
                  {processFlow && <ProcessFlow flow={processFlow} />}
                </div>
              ))}
            </div>
          </section>
        )}

        {summary.keyPoints && summary.keyPoints.length > 0 && (
          <section>
            <SectionTitle icon={Check}>Key takeaways</SectionTitle>
            <ul className="mt-3 space-y-2.5 print:mt-1 print:space-y-0">
              {summary.keyPoints.map((point, i) => (
                <li key={i} className="flex gap-3 text-[15px] leading-7 print:text-[8.5pt] print:leading-snug">
                  <span className="mt-2.5 size-1.5 shrink-0 rounded-full bg-accent print:mt-1.5 print:size-1 print:bg-black" />
                  <span className="min-w-0 flex-1">
                    <FormattedText text={point} />
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {summary.confusedTerms.length > 0 && (
          <section>
            <SectionTitle icon={Shuffle}>Don&apos;t mix these up</SectionTitle>
            <div className="mt-3 grid gap-3 sm:grid-cols-2 print:mt-1 print:grid-cols-2 print:gap-1.5">
              {summary.confusedTerms.map(({ termA, termB, difference }, i) => (
                <div key={i} className="rounded-xl border border-warn/30 bg-warn-soft/50 p-4 print:break-inside-avoid print:rounded-md print:border-black/30 print:bg-transparent print:p-1.5">
                  <p className="flex flex-wrap items-center gap-x-2 font-semibold print:text-[9pt]">
                    <FormattedText text={termA} />
                    <span className="text-xs font-normal uppercase tracking-wider text-warn print:text-black">vs</span>
                    <FormattedText text={termB} />
                  </p>
                  <p className="mt-1.5 text-sm leading-6 text-muted print:mt-0 print:text-[8.5pt] print:leading-snug print:text-black">
                    <FormattedText text={difference} />
                  </p>
                </div>
              ))}
            </div>
          </section>
        )}

        {summary.keyTerms.length > 0 && (
          <section>
            <SectionTitle icon={Tag}>Glossary</SectionTitle>
            <dl className="mt-3 grid gap-3 sm:grid-cols-2 print:mt-1 print:grid-cols-3 print:gap-x-3 print:gap-y-1">
              {summary.keyTerms.map(({ term, definition }, i) => (
                <div key={i} className="rounded-xl border border-line bg-bg/50 p-4 print:break-inside-avoid print:border-0 print:bg-transparent print:p-0">
                  <dt className="font-semibold text-accent print:inline print:text-[8.5pt] print:text-black">
                    <FormattedText text={term} />
                    <span className="hidden print:inline">: </span>
                  </dt>
                  <dd className="mt-1.5 text-sm leading-6 text-muted print:mt-0 print:inline print:text-[8.5pt] print:leading-snug print:text-black">
                    <FormattedText text={definition} />
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        )}

        {summary.memoryTricks.length > 0 && (
          <section className="rounded-xl border border-line bg-surface-2/60 p-4 sm:p-5 print:break-inside-avoid print:rounded-none print:border-0 print:border-t print:border-black/30 print:bg-transparent print:p-0 print:pt-1.5">
            <SectionTitle icon={Lightbulb}>Memory tricks</SectionTitle>
            <ul className="mt-3 space-y-2.5 print:mt-1 print:space-y-0.5">
              {summary.memoryTricks.map((trick, i) => (
                <li key={i} className="flex gap-3 text-[15px] leading-7 print:text-[8.5pt] print:leading-snug">
                  <Lightbulb className="mt-1.5 size-4 shrink-0 text-warn print:hidden" />
                  <span className="min-w-0 flex-1">
                    <FormattedText text={trick} />
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}

        <p className={`text-xs text-muted print:hidden ${draft ? "hidden" : ""}`}>
          Built only from the uploaded material. Check anything surprising against the original notes.
        </p>
      </div>
    </ClozeContext>
  );
}
