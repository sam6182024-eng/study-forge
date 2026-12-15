/**
 * The optional exam timer. Time left is always worked out from the deadline and the clock,
 * never by counting ticks, so it stays right when the tab is in the background or the phone
 * is locked (timers there run late or not at all).
 */

/** The time limit and time taken of a timed exam, in seconds. */
export type ExamTiming = { timeLimit: number; timeUsed: number };

/** An exam's time limit and time taken if it was timed; nothing at all otherwise. */
export function timingOf(attempt: { timeLimit?: number; timeUsed?: number }): Partial<ExamTiming> {
  return attempt.timeLimit && attempt.timeUsed !== undefined
    ? { timeLimit: attempt.timeLimit, timeUsed: attempt.timeUsed }
    : {};
}

/** Suggested time: one minute per question. */
export const MINUTES_PER_QUESTION = 1;
export const MIN_TIMER_MINUTES = 1;
export const MAX_TIMER_MINUTES = 300;

/** The suggested time limit, in minutes, for an exam of `questions` questions. */
export function suggestedMinutes(questions: number) {
  return clampMinutes(questions * MINUTES_PER_QUESTION);
}

/** A whole number of minutes within the allowed range. */
export function clampMinutes(minutes: number) {
  if (!Number.isFinite(minutes)) return MIN_TIMER_MINUTES;
  return Math.min(MAX_TIMER_MINUTES, Math.max(MIN_TIMER_MINUTES, Math.round(minutes)));
}

/** Whole seconds left before `deadline` (ms), never below zero. */
export function secondsLeft(deadline: number, now: number) {
  return Math.max(0, Math.ceil((deadline - now) / 1000));
}

/** "4:05", "12:00", "1:02:03". */
export function clock(seconds: number) {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}

/** "20 minutes", "1 minute", "30 seconds", "1 hour 5 minutes": for screen readers and results. */
export function spokenDuration(seconds: number) {
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return `${s} ${s === 1 ? "second" : "seconds"}`;
  const totalMinutes = Math.round(s / 60);
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  const minutes = `${m} ${m === 1 ? "minute" : "minutes"}`;
  if (h === 0) return minutes;
  const hours = `${h} ${h === 1 ? "hour" : "hours"}`;
  return m === 0 ? hours : `${hours} ${minutes}`;
}

/**
 * The points at which a screen reader hears the time left: every 5 minutes, then at 1 minute
 * and 30 seconds. Only points below the limit (the start is announced separately).
 */
export function announcePoints(limitSeconds: number) {
  const points: number[] = [];
  for (let t = Math.floor((limitSeconds - 1) / 300) * 300; t >= 300; t -= 300) points.push(t);
  for (const t of [60, 30]) if (t < limitSeconds) points.push(t);
  return points;
}

/**
 * The announcement point reached at `left` seconds, or null if none has been reached yet.
 * After the phone was locked past several points, only the latest one counts, so the
 * student hears one up-to-date message rather than a backlog.
 */
export function reachedPoint(left: number, limitSeconds: number) {
  const reached = announcePoints(limitSeconds).filter((t) => left <= t);
  return reached.length ? reached[reached.length - 1] : null;
}
