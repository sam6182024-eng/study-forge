/**
 * "Did students come back?" without knowing who anyone is. The browser remembers the day it
 * first studied or made a kit, and tells the server twice at most: once on that first day, and
 * once if it's used again on a later day within a week. No ID is sent, only that start day, so
 * the admin page can show what share of each day's new students came back.
 */

/** How many days after starting a return still counts. */
export const CAME_BACK_DAYS = 7;

export type StartRecord = {
  /** The student's own calendar day they started (YYYY-MM-DD), to tell a later day apart. */
  local: string;
  /** The same moment as a UTC day, the key the server counts it under. */
  utc: string;
  /** Nothing more to send: came back already, the week passed, or they used StudyForge before this was counted. */
  done?: true;
};

export type CameBackStep =
  | { send: { event: "start" }; next: StartRecord }
  | { send: { event: "back"; startedOn: string }; next: StartRecord }
  | { send: null; next: StartRecord | null };

const dayNumber = (day: string) => Date.parse(`${day}T00:00:00Z`) / 86_400_000;

/**
 * What to send for one use of StudyForge today, and what to remember. `usedBefore` is true when
 * this browser already has study days or kits from earlier days (from before counting began):
 * such a student isn't new, so isn't counted at all.
 */
export function cameBackStep(record: StartRecord | null, today: { local: string; utc: string }, usedBefore: boolean): CameBackStep {
  if (!record) {
    const next: StartRecord = { local: today.local, utc: today.utc };
    return usedBefore ? { send: null, next: { ...next, done: true } } : { send: { event: "start" }, next };
  }
  if (record.done || today.local === record.local) return { send: null, next: record };
  const days = dayNumber(today.local) - dayNumber(record.local);
  if (days < 1 || days > CAME_BACK_DAYS) return { send: null, next: { ...record, done: true } };
  return { send: { event: "back", startedOn: record.utc }, next: { ...record, done: true } };
}

/** Whether a start day sent with "back" is one the server should count (the last 8 UTC days, not the future). */
export function validStartDay(startedOn: string, todayUtc: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startedOn)) return false;
  const age = dayNumber(todayUtc) - dayNumber(startedOn);
  return Number.isFinite(age) && age >= 0 && age <= CAME_BACK_DAYS + 1;
}
