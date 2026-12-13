/**
 * Flashcard reminders: when to send one and what it says. Pure functions with no imports, so the
 * browser, the API route, the scheduled job and the tests all share them.
 *
 * The browser sends a summary of its flashcard schedule: for each kit, how many cards fall due on
 * each local day ("2026-12-15"). Only cards the student has reviewed at least once count; new
 * cards aren't "due", or every unopened kit would nag forever. A reminder goes out at the chosen
 * hour, in the student's time zone, on the first day with something due, at most once a day.
 */

/** Cards of one kit that fall due on one local day. */
export type DueEntry = {
  /** The kit's id in the browser's history (opens it when the notification is tapped). */
  kit: string;
  title: string;
  /** Local calendar day, YYYY-MM-DD. */
  day: string;
  count: number;
};

export type ReminderPlan = { day: string; at: number };

export const DEFAULT_REMINDER_HOUR = 17;
/** Keeps the summary small: the earliest days matter most. */
export const MAX_DUE_ENTRIES = 400;

const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function isValidDay(day: string) {
  if (!DAY_PATTERN.test(day)) return false;
  const [y, m, d] = day.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

export function isValidTimeZone(tz: string) {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** Calendar day after `day`. */
export function nextDay(day: string) {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
}

/** Wall-clock parts of an instant in a time zone. */
function partsIn(tz: string, at: number) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(at));
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  return { y: get("year"), m: get("month"), d: get("day"), h: get("hour"), min: get("minute"), s: get("second") };
}

/** The local calendar day an instant falls on in a time zone. */
export function dayIn(tz: string, at: number) {
  const { y, m, d } = partsIn(tz, at);
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/**
 * The instant it's `hour`:00 on `day` in a time zone. When the clock skips that hour (a daylight
 * saving jump), it's the first instant after the gap.
 */
export function instantAt(day: string, hour: number, tz: string) {
  const [y, m, d] = day.split("-").map(Number);
  const wanted = Date.UTC(y, m - 1, d, hour);
  // Guess with the zone's offset at that moment, then correct once for a DST change in between.
  let at = wanted;
  for (let i = 0; i < 2; i++) {
    const p = partsIn(tz, at);
    const shown = Date.UTC(p.y, p.m - 1, p.d, p.h, p.min, p.s);
    at += wanted - shown;
  }
  // In a gap the guess lands on the hour before it (e.g. 01:00 for a skipped 02:00): step past.
  if (partsIn(tz, at).h < hour && dayIn(tz, at) === day) at += 3_600_000;
  return at;
}

/** Cards due by the end of `day` (due earlier and not reviewed yet still count). */
export function dueBy(entries: DueEntry[], day: string) {
  return entries.reduce((n, e) => (e.day <= day ? n + e.count : n), 0);
}

/**
 * When the next reminder goes out: the chosen hour on the first day that has cards due, hasn't
 * had a reminder yet, and hasn't passed that hour. Null when nothing is due.
 */
export function nextReminder(opts: {
  entries: DueEntry[];
  hour: number;
  tz: string;
  now: number;
  lastSentDay?: string | null;
}): ReminderPlan | null {
  const { entries, hour, tz, now, lastSentDay } = opts;
  if (entries.length === 0) return null;
  let day = dayIn(tz, now);
  if (instantAt(day, hour, tz) <= now) day = nextDay(day);
  const firstDue = entries.reduce((min, e) => (e.day < min ? e.day : min), entries[0].day);
  if (firstDue > day) day = firstDue;
  if (lastSentDay && day <= lastSentDay) day = nextDay(lastSentDay);
  return { day, at: instantAt(day, hour, tz) };
}

export type ReminderMessage = { title: string; body: string; url: string; count: number };

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** What the notification says on `day`, or null when nothing is due. */
export function reminderMessage(entries: DueEntry[], day: string): ReminderMessage | null {
  const byKit = new Map<string, { title: string; count: number }>();
  for (const e of entries) {
    if (e.day > day) continue;
    const k = byKit.get(e.kit) ?? { title: e.title, count: 0 };
    k.count += e.count;
    byKit.set(e.kit, k);
  }
  const kits = [...byKit.entries()].sort((a, b) => b[1].count - a[1].count);
  const count = kits.reduce((n, [, k]) => n + k.count, 0);
  if (count === 0) return null;
  const [topId, top] = kits[0];
  const title = `${plural(count, "flashcard")} due`;
  const where = kits.length === 1 ? top.title : `${top.title} and ${plural(kits.length - 1, "other kit")}`;
  return {
    title,
    body: `${where}. A few minutes now keeps them fresh.`,
    url: `/?review=${encodeURIComponent(topId)}`,
    count,
  };
}

/**
 * The summary the browser sends: started cards grouped by kit and due day, earliest first.
 * Takes the minimum it needs from each saved kit, so it works on stored data as-is.
 */
export function dueEntries(
  kits: { id: string; kit: { title: string; flashcards: { id: string }[] }; srs?: Record<string, { due: string }> }[],
): DueEntry[] {
  const out: DueEntry[] = [];
  for (const saved of kits) {
    const counts = new Map<string, number>();
    for (const card of saved.kit.flashcards) {
      const due = saved.srs?.[card.id]?.due;
      if (due && isValidDay(due)) counts.set(due, (counts.get(due) ?? 0) + 1);
    }
    // Titles can hold **bold** and $math$; notifications show plain text.
    const title = plainTitle(saved.kit.title);
    for (const [day, count] of counts) out.push({ kit: saved.id, title, day, count });
  }
  return out.sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0)).slice(0, MAX_DUE_ENTRIES);
}

/** A kit title without Markdown bold or math delimiters, cut to fit a notification. */
export function plainTitle(title: string) {
  const plain = title.replace(/\*\*/g, "").replace(/\$/g, "").replace(/\s+/g, " ").trim();
  return plain.length > 80 ? `${plain.slice(0, 79)}…` : plain || "Your study kit";
}
