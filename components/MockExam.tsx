"use client";

import { useMemo } from "react";
import { ArrowLeft } from "lucide-react";
import { recordQuizResults, removeQuestion, resolveMissed } from "@/lib/store";
import { noteStudied } from "@/lib/sign-in-prompt";
import { noteRatingActivity, requestRatingPrompt } from "@/lib/rating-prompt";
import { mockQuestions, MOCK_SIZES, pickBalanced, resultsByKit, splitMockId, type MockQuestion } from "@/lib/mock-exam";
import { shortDate, untilText, type ExamGroup } from "@/lib/exam-plan";
import { daysBetween, useToday } from "@/lib/srs";
import { QuizTab, type ExamRecord } from "./QuizTab";
import { FormattedText } from "./FormattedText";

/** Questions in a mock exam are MockQuestions: pickBalanced chose them from mockQuestions. */
const asMock = (q: unknown) => q as MockQuestion;

/** Splits question ids by the kit they came from, in each kit's own ids. */
function idsByKit(ids: string[]) {
  const byKit = new Map<string, string[]>();
  for (const id of ids) {
    const parts = splitMockId(id);
    if (parts) byKit.set(parts.kitId, [...(byKit.get(parts.kitId) ?? []), parts.questionId]);
  }
  return byKit;
}

/** Saves a mock exam with the kits it came from, as if each part were taken on its own. */
const MOCK_RECORD: ExamRecord = {
  result: (final, answers, timing) => {
    // A timed mock exam is one sitting: each kit's part keeps the whole exam's time.
    const parts = resultsByKit(final.map(asMock), answers).map((p) => ({ ...p, result: { ...p.result, ...timing } }));
    recordQuizResults(parts);
    noteStudied(parts.map((p) => p.kitId));
    noteRatingActivity("exam", []);
    requestRatingPrompt(2500);
  },
  retake: (attemptedIds, stillMissedIds) => {
    const still = idsByKit(stillMissedIds);
    for (const [kitId, attempted] of idsByKit(attemptedIds)) resolveMissed(kitId, attempted, still.get(kitId) ?? []);
  },
  remove: (id) => {
    const parts = splitMockId(id);
    return parts ? removeQuestion(parts.kitId, parts.questionId) : false;
  },
};

/** One practice exam drawn from every kit a test covers. */
export function MockExam({ group, onClose }: { group: ExamGroup; onClose: () => void }) {
  const today = useToday();
  const questions = useMemo(() => mockQuestions(group.kits), [group.kits]);
  const many = group.kits.length > 1;

  return (
    <section aria-labelledby="mock-exam-title" className="rounded-2xl border border-line bg-surface">
      <div className="border-b border-line px-5 pt-4 pb-5 sm:px-7">
        <button
          type="button"
          onClick={onClose}
          className="-ml-2 flex min-h-9 items-center gap-1.5 rounded-lg px-2 text-sm text-muted transition hover:bg-surface-2 hover:text-ink"
        >
          <ArrowLeft className="size-4" /> Today&apos;s study
        </button>
        <h1 id="mock-exam-title" className="mt-2 text-2xl font-semibold tracking-tight">
          Mock exam: {group.name}
        </h1>
        <p className="mt-1 text-sm text-muted">
          {today && `${shortDate(group.date)} · ${untilText(daysBetween(today, group.date))} · `}
          Questions from{" "}
          {group.kits.map((k, i) => (
            <span key={k.id}>
              {i > 0 && (i === group.kits.length - 1 ? " and " : ", ")}
              <FormattedText text={k.kit.title} />
            </span>
          ))}
          . Each kit keeps its part of the score, and missed questions go to its Review tab.
        </p>
      </div>
      <div className="p-5 sm:p-7">
        <QuizTab
          kitId={null}
          kitTitle={group.name}
          questions={questions}
          record={MOCK_RECORD}
          pick={(list, count) => pickBalanced(list.map(asMock), count)}
          sizes={MOCK_SIZES}
          defaultSize={20}
          from={many ? `these ${group.kits.length} kits'` : "this kit's"}
          title="Practice exam: all kits"
          titleFor={many ? (q) => asMock(q).kitTitle : undefined}
        />
      </div>
    </section>
  );
}
