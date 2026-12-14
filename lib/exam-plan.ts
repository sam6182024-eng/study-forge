/**
 * The exam planner: groups kits by the test they're for and works out, from what's saved in
 * the browser, what to study today so everything is covered by the test day.
 *
 * The plan isn't stored. It's recalculated from the kits each time, so it keeps up with
 * whatever the student actually did (more, less, or nothing) and never goes stale.
 *
 * - New cards and unmastered learning points are spread evenly over the days left before
 *   the final review, so they're all started by then.
 * - Cards already studied follow spaced repetition, and every one comes back once in the
 *   final review (see effectiveDue in lib/srs.ts).
 * - A practice exam is suggested in the last week, every few days, and once more in the
 *   final review.
 */
import {
  addDays,
  daysBetween,
  effectiveDue,
  FINAL_REVIEW_DAYS,
  finalReviewStart,
  isMastered,
  localDay,
} from "./srs";
import { examHistory, examKey, masteryStatus, quizPercent, type KitExam, type SavedKit } from "./store";
import { LOCALE } from "./locale";

export const MAX_EXAM_NAME_CHARS = 60;
/** How far ahead a test can be planned. */
export const MAX_DAYS_AHEAD = 365;
/** Practice exams are suggested from this many days before the test... */
const PRACTICE_FROM_DAYS = 7;
/** ...when the last one was at least this many days ago. */
const PRACTICE_EVERY_DAYS = 3;

export type ExamGroup = KitExam & { key: string; kits: SavedKit[] };

/** Every planned test with its kits, soonest first. */
export function examGroups(history: SavedKit[]): ExamGroup[] {
  const groups = new Map<string, ExamGroup>();
  for (const saved of history) {
    if (!saved.exam) continue;
    const key = examKey(saved.exam);
    const group = groups.get(key);
    if (group) group.kits.push(saved);
    else groups.set(key, { ...saved.exam, key, kits: [saved] });
  }
  return [...groups.values()].sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name));
}

/** A cleaned test name, or null if it's empty. */
export function cleanExamName(name: string) {
  const clean = name.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, MAX_EXAM_NAME_CHARS);
  return clean || null;
}

/** Why a test can't be planned for `date`, or null if it can. */
export function examDateProblem(date: string, today: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date))) return "Pick the test's date.";
  if (date < today) return "That date has passed. Pick today or a later day.";
  if (daysBetween(today, date) > MAX_DAYS_AHEAD) return "Pick a date within the next year.";
  return null;
}

export type KitTasks = {
  saved: SavedKit;
  /** Studied cards due today. */
  due: number;
  /** New cards to start today, and how many are still unseen in total. */
  newToday: number;
  newLeft: number;
  /** Learning points to work on today, and how many aren't mastered yet. */
  pointsToday: number;
  pointsLeft: number;
};

export type PracticeSuggestion = {
  kitId: string;
  /** "first": never tried one; "check": time for another; "final": one last run before the test. */
  reason: "first" | "check" | "final";
};

export type ExamPlan = {
  /** Days until the test: 0 on the day itself. */
  daysLeft: number;
  /** In the last FINAL_REVIEW_DAYS days. */
  finalReview: boolean;
  /** Every kit in the test, with today's share of the work. */
  kits: KitTasks[];
  totals: { due: number; newToday: number; pointsToday: number };
  practice: PracticeSuggestion | null;
  /** 0-100: how much of the test's material is learned (see readiness). */
  readiness: number;
  /** Nothing left for today. */
  doneToday: boolean;
};

/** Today's share of `left` items when `days` days remain: even, rounded up, at least one. */
function share(left: number, days: number) {
  return left === 0 ? 0 : Math.min(left, Math.ceil(left / Math.max(1, days)));
}

/**
 * How much of the test's material is learned, 0-100: cards mastered (40%), learning points
 * mastered (30%) and the latest practice exam score (30%; 0 until there is one). Each kit
 * counts by its number of cards, so a big kit weighs more than a small one.
 */
export function readiness(kits: SavedKit[]) {
  let weighted = 0;
  let weight = 0;
  for (const saved of kits) {
    const { flashcards, learningPoints } = saved.kit;
    const cards = flashcards.length
      ? flashcards.filter((c) => isMastered(c.id, saved.srs, saved.review)).length / flashcards.length
      : 0;
    const points = learningPoints.length
      ? learningPoints.filter((lp) => masteryStatus(saved.mastery?.[lp.id]) === "mastered").length /
        learningPoints.length
      : cards;
    const exam = (quizPercent(saved.quizResult) ?? 0) / 100;
    const w = Math.max(1, flashcards.length);
    weighted += (0.4 * cards + 0.3 * points + 0.3 * exam) * w;
    weight += w;
  }
  return weight ? Math.round((weighted / weight) * 100) : 0;
}

/** Today's plan for a test (on or after `today`). */
export function planFor(group: ExamGroup, today: string): ExamPlan {
  const daysLeft = daysBetween(today, group.date);
  const finalReview = daysLeft < FINAL_REVIEW_DAYS;
  // Days left to start new material: everything is started by the final review.
  const startDays = Math.max(1, daysLeft - (FINAL_REVIEW_DAYS - 1));

  const kits = group.kits.map((saved): KitTasks => {
    let due = 0;
    let newLeft = 0;
    for (const card of saved.kit.flashcards) {
      const s = saved.srs?.[card.id];
      if (!s) newLeft++;
      else if (effectiveDue(s, today, group.date) <= today) due++;
    }
    const pointsLeft = saved.kit.learningPoints.filter(
      (lp) => masteryStatus(saved.mastery?.[lp.id]) !== "mastered",
    ).length;
    return { saved, due, newToday: share(newLeft, startDays), newLeft, pointsToday: share(pointsLeft, startDays), pointsLeft };
  });

  const totals = {
    due: kits.reduce((n, k) => n + k.due, 0),
    newToday: kits.reduce((n, k) => n + k.newToday, 0),
    pointsToday: kits.reduce((n, k) => n + k.pointsToday, 0),
  };
  const practice = practiceFor(group, today, daysLeft);
  return {
    daysLeft,
    finalReview,
    kits,
    totals,
    practice,
    readiness: readiness(group.kits),
    doneToday: totals.due + totals.newToday + totals.pointsToday === 0 && !practice,
  };
}

/** Whether to suggest a practice exam today, and on which kit. */
function practiceFor(group: ExamGroup, today: string, daysLeft: number): PracticeSuggestion | null {
  if (daysLeft > PRACTICE_FROM_DAYS) return null;
  const withQuiz = group.kits.filter((k) => k.kit.quiz.length > 0);
  if (withQuiz.length === 0) return null;

  // The kit that most needs one: never tried, else the oldest last attempt.
  const lastTaken = (k: SavedKit) => examHistory(k.quizResult).at(-1)?.takenAt ?? 0;
  const kit = [...withQuiz].sort((a, b) => lastTaken(a) - lastTaken(b))[0];
  const taken = lastTaken(kit);
  if (!taken) return { kitId: kit.id, reason: "first" };

  const takenDay = localDay(new Date(taken));
  if (daysLeft < FINAL_REVIEW_DAYS && takenDay < finalReviewStart(group.date)) {
    return { kitId: kit.id, reason: "final" };
  }
  if (takenDay <= addDays(today, -PRACTICE_EVERY_DAYS)) return { kitId: kit.id, reason: "check" };
  return null;
}

/**
 * The kits with each studied card's due date moved earlier where a coming test needs it,
 * for the reminder summary (lib/reminders.ts), which reads `srs[card].due`.
 */
export function withExamDues(history: SavedKit[], today: string): SavedKit[] {
  return history.map((saved) => {
    const date = saved.exam?.date;
    if (!date || date < today || !saved.srs) return saved;
    const srs = Object.fromEntries(
      Object.entries(saved.srs).map(([id, s]) => [id, { ...s, due: effectiveDue(s, today, date) }]),
    );
    return { ...saved, srs };
  });
}

/** "Thu 15 Jan" for a local date. */
export function shortDate(day: string) {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(LOCALE, { weekday: "short", day: "numeric", month: "short" });
}

/** "today", "tomorrow", "in 12 days" */
export function untilText(daysLeft: number) {
  if (daysLeft <= 0) return "today";
  if (daysLeft === 1) return "tomorrow";
  return `in ${daysLeft} days`;
}
