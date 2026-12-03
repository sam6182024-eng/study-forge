import { BookOpen, Check, ListTree, Tag } from "lucide-react";
import type { StudyKit } from "@/lib/schema";
import { Paragraphs } from "./Paragraphs";
import { FormattedText } from "./FormattedText";

export function SummaryTab({ summary }: { summary: StudyKit["summary"] }) {
  return (
    <div className="space-y-8">
      <section>
        <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted">
          <BookOpen className="size-4" /> Overview
        </h3>
        <Paragraphs text={summary.overview} className="mt-3 space-y-3 text-[15px] leading-7" />
      </section>

      {summary.sections.length > 0 && (
        <section>
          <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted">
            <ListTree className="size-4" /> In depth
          </h3>
          <div className="mt-3 space-y-6">
            {summary.sections.map(({ heading, content }, i) => (
              <div key={i} className="border-l-2 border-accent/40 pl-4">
                <h4 className="font-semibold"><FormattedText text={heading} /></h4>
                <Paragraphs text={content} className="mt-2 space-y-3 text-[15px] leading-7 text-ink/90" />
              </div>
            ))}
          </div>
        </section>
      )}

      <section>
        <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted">
          <Check className="size-4" /> Key takeaways
        </h3>
        <ul className="mt-3 space-y-2.5">
          {summary.keyPoints.map((point, i) => (
            <li key={i} className="flex gap-3 text-[15px] leading-7">
              <span className="mt-2.5 size-1.5 shrink-0 rounded-full bg-accent" />
              <span><FormattedText text={point} /></span>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted">
          <Tag className="size-4" /> Glossary
        </h3>
        <dl className="mt-3 grid gap-3 sm:grid-cols-2">
          {summary.keyTerms.map(({ term, definition }, i) => (
            <div key={i} className="rounded-xl border border-line bg-bg/50 p-4">
              <dt className="font-semibold text-accent"><FormattedText text={term} /></dt>
              <dd className="mt-1.5 text-sm leading-6 text-muted"><FormattedText text={definition} /></dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}
