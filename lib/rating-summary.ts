import type { RatingActivity } from "./feedback-events";

/** The parts of a stored rating the admin summary reads (see lib/feedback-store.ts). */
export type RatingRecord = {
  type: "rating";
  rating: number;
  comment?: string;
  activity: RatingActivity;
  at: string;
  student?: string;
};

export type RatingWeek = { start: string; count: number; average: number | null };

export type RatingSummary = {
  total: number;
  average: number | null;
  /** How many ratings of 1, 2, 3, 4 and 5. */
  distribution: [number, number, number, number, number];
  /** Different anonymous codes (a student counts once however often they rate). */
  students: number;
  byActivity: Record<RatingActivity, number>;
  /** The last `weeks` weeks, oldest first, each starting on a Monday (UTC, as YYYY-MM-DD). */
  trend: RatingWeek[];
  /** The newest ratings that came with a comment. */
  recentComments: RatingRecord[];
};

const DAY_MS = 24 * 60 * 60 * 1000;

/** The Monday (UTC) of the week a time falls in, as YYYY-MM-DD. */
export function weekStart(time: number) {
  const day = new Date(time);
  const sinceMonday = (day.getUTCDay() + 6) % 7;
  return new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate() - sinceMonday)).toISOString().slice(0, 10);
}

const mean = (values: number[]) => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : null);

/** Totals for the admin page from stored ratings (any order). */
export function summariseRatings(ratings: RatingRecord[], now = Date.now(), weeks = 8, comments = 5): RatingSummary {
  const valid = ratings.filter((r) => Number.isInteger(r.rating) && r.rating >= 1 && r.rating <= 5);
  const distribution: RatingSummary["distribution"] = [0, 0, 0, 0, 0];
  for (const r of valid) distribution[r.rating - 1]++;

  const thisWeek = Date.parse(weekStart(now));
  const trend: RatingWeek[] = [];
  for (let i = weeks - 1; i >= 0; i--) {
    const start = new Date(thisWeek - i * 7 * DAY_MS).toISOString().slice(0, 10);
    const inWeek = valid.filter((r) => weekStart(Date.parse(r.at)) === start).map((r) => r.rating);
    trend.push({ start, count: inWeek.length, average: mean(inWeek) });
  }

  return {
    total: valid.length,
    average: mean(valid.map((r) => r.rating)),
    distribution,
    students: new Set(valid.map((r) => r.student).filter(Boolean)).size,
    byActivity: {
      flashcards: valid.filter((r) => r.activity === "flashcards").length,
      exam: valid.filter((r) => r.activity === "exam").length,
    },
    trend,
    recentComments: valid
      .filter((r) => r.comment)
      .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
      .slice(0, comments),
  };
}
