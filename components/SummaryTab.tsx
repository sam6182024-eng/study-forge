import { BookOpen, Check, Tag } from "lucide-react";
import type { StudyKit } from "@/lib/schema";

export function SummaryTab({ summary }: { summary: StudyKit["summary"] }) {
  return (
    <div className="space-y-8">
      <section>
        <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted">
          <BookOpen className="size-4" /> Overview
        </h3>
        <div className="mt-3 space-y-3 text-[15px] leading-7">
          {summary.overview
            .split(/\n{2,}/)
            .filter(Boolean)
            .map((para, i) => (
              <p key={i}>{para}</p>
            ))}
        </div>
      </section>

      <section>
        <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted">
          <Check className="size-4" /> Key takeaways
        </h3>
        <ul className="mt-3 space-y-2.5">
          {summary.keyPoints.map((point, i) => (
            <li key={i} className="flex gap-3 text-[15px] leading-7">
              <span className="mt-2.5 size-1.5 shrink-0 rounded-full bg-accent" />
              <span>{point}</span>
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
              <dt className="font-semibold text-accent">{term}</dt>
              <dd className="mt-1.5 text-sm leading-6 text-muted">{definition}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}
