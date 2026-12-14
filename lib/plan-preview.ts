/**
 * A day-by-day study plan for the home page's preview, made by the real exam planner.
 *
 * planFor (lib/exam-plan.ts) only ever works out *today's* share, from what the student has
 * done so far. To show a whole week, this runs it once per day and, in between, does that
 * day's work the way a student following the plan would: every card due or new today rated
 * "good", today's mastery points passed, and the suggested practice exam taken. Nothing is
 * saved; it never touches the student's own kits.
 */
import { planFor, type ExamGroup } from "./exam-plan";
import { addDays, effectiveDue, schedule } from "./srs";
import { examHistory, examKey, masteryStatus, type KitExam, type SavedKit } from "./store";
import type { StudyKit } from "./schema";

export type PlanDay = {
  /** Local date, e.g. "2026-12-14". */
  day: string;
  /** Days until the test: 0 is the test day. */
  daysLeft: number;
  newCards: number;
  dueCards: number;
  points: number;
  practice: boolean;
  finalReview: boolean;
};

/** Noon on a local date, in ms: a plain "sometime that day" for the saved timestamps. */
function noon(day: string) {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d, 12).getTime();
}

/**
 * The plan for `kit` with a test `daysAhead` days after `today`, one entry per day from
 * today up to and including the test day.
 */
export function previewPlan(kit: StudyKit, today: string, daysAhead: number): PlanDay[] {
  const exam: KitExam = { name: "Test", date: addDays(today, daysAhead) };
  let saved: SavedKit = { id: "plan-preview", createdAt: 0, sourceNames: [], kit, review: [], srs: {}, mastery: {}, exam };
  const days: PlanDay[] = [];

  for (let i = 0; i <= daysAhead; i++) {
    const day = addDays(today, i);
    const group: ExamGroup = { ...exam, key: examKey(exam), kits: [saved] };
    const plan = planFor(group, day);
    const tasks = plan.kits[0];
    days.push({
      day,
      daysLeft: plan.daysLeft,
      newCards: tasks.newToday,
      dueCards: tasks.due,
      points: tasks.pointsToday,
      practice: plan.practice !== null,
      finalReview: plan.finalReview,
    });

    // Do the day's work, as a student following the plan would.
    const at = noon(day);
    const srs = { ...saved.srs };
    let fresh = tasks.newToday;
    for (const card of kit.flashcards) {
      const s = srs[card.id];
      if (!s) {
        if (fresh > 0) {
          srs[card.id] = schedule(undefined, "good", day, at);
          fresh--;
        }
      } else if (effectiveDue(s, day, exam.date) <= day) {
        srs[card.id] = schedule(s, "good", day, at);
      }
    }
    const mastery = { ...saved.mastery };
    let points = tasks.pointsToday;
    for (const lp of kit.learningPoints) {
      if (points === 0) break;
      if (masteryStatus(mastery[lp.id]) === "mastered") continue;
      mastery[lp.id] = { correct: 3, total: 3, attemptedAt: at };
      points--;
    }
    let quizResult = saved.quizResult;
    if (plan.practice) {
      const attempt = { takenAt: at, correct: kit.quiz.length, total: kit.quiz.length };
      quizResult = { ...attempt, missedIds: [], history: [...examHistory(quizResult), attempt] };
    }
    saved = { ...saved, srs, mastery, quizResult };
  }
  return days;
}
