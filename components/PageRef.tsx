import { BookOpen } from "lucide-react";

/** Where in the student's own file an answer comes from ("PDF page 12"). Nothing if it isn't known. */
export function PageRef({ page, className = "mt-2" }: { page?: string; className?: string }) {
  if (!page) return null;
  return (
    <p className={`flex items-start gap-1.5 text-xs leading-5 text-ink/75 ${className}`}>
      <BookOpen className="mt-[3px] size-3.5 shrink-0" aria-hidden />
      <span className="min-w-0 [overflow-wrap:anywhere]">From {page}</span>
    </p>
  );
}
