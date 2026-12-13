/** Unit tests for lib/reminder-schedule.ts: when flashcard reminders go out and what they say. */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  dayIn,
  dueBy,
  dueEntries,
  instantAt,
  isValidDay,
  isValidTimeZone,
  MAX_DUE_ENTRIES,
  nextDay,
  nextReminder,
  plainTitle,
  reminderMessage,
} from "../lib/reminder-schedule.ts";

const DUBAI = "Asia/Dubai"; // UTC+4, no daylight saving
const NY = "America/New_York"; // UTC-5, UTC-4 in summer
const iso = (ms) => new Date(ms).toISOString();

test("instantAt finds the hour on a day in a fixed-offset zone", () => {
  assert.equal(iso(instantAt("2026-12-15", 17, DUBAI)), "2026-12-15T13:00:00.000Z");
  assert.equal(iso(instantAt("2026-12-15", 0, DUBAI)), "2026-12-14T20:00:00.000Z");
  assert.equal(iso(instantAt("2026-12-15", 9, "UTC")), "2026-12-15T09:00:00.000Z");
});

test("instantAt follows daylight saving time", () => {
  assert.equal(iso(instantAt("2026-01-15", 17, NY)), "2026-01-15T22:00:00.000Z"); // EST
  assert.equal(iso(instantAt("2026-07-15", 17, NY)), "2026-07-15T21:00:00.000Z"); // EDT
  // 8 March 2026: 02:00 doesn't exist in New York; land just after the gap (03:00 EDT = 07:00Z).
  assert.equal(iso(instantAt("2026-03-08", 2, NY)), "2026-03-08T07:00:00.000Z");
  // The days either side of the change still land on 17:00 local.
  assert.equal(iso(instantAt("2026-03-07", 17, NY)), "2026-03-07T22:00:00.000Z");
  assert.equal(iso(instantAt("2026-03-08", 17, NY)), "2026-03-08T21:00:00.000Z");
});

test("dayIn gives the local calendar day", () => {
  assert.equal(dayIn(DUBAI, Date.parse("2026-12-14T21:00:00Z")), "2026-12-15");
  assert.equal(dayIn(NY, Date.parse("2026-12-15T03:00:00Z")), "2026-12-14");
});

test("nextDay rolls over months and years", () => {
  assert.equal(nextDay("2026-12-31"), "2027-01-01");
  assert.equal(nextDay("2028-02-28"), "2028-02-29");
});

test("isValidDay and isValidTimeZone reject nonsense", () => {
  assert.ok(isValidDay("2026-12-15"));
  assert.ok(!isValidDay("2026-02-30"));
  assert.ok(!isValidDay("15/12/2026"));
  assert.ok(isValidTimeZone(DUBAI));
  assert.ok(!isValidTimeZone("Mars/Olympus_Mons"));
});

const entry = (day, count, kit = "k1", title = "Biology") => ({ kit, title, day, count });

test("no entries means no reminder", () => {
  assert.equal(nextReminder({ entries: [], hour: 17, tz: DUBAI, now: Date.now() }), null);
});

test("cards due today, before the hour: remind today", () => {
  const now = Date.parse("2026-12-15T08:00:00Z"); // 12:00 in Dubai
  const plan = nextReminder({ entries: [entry("2026-12-15", 5)], hour: 17, tz: DUBAI, now });
  assert.deepEqual(plan, { day: "2026-12-15", at: Date.parse("2026-12-15T13:00:00Z") });
});

test("cards due today, after the hour: remind tomorrow", () => {
  const now = Date.parse("2026-12-15T14:00:00Z"); // 18:00 in Dubai
  const plan = nextReminder({ entries: [entry("2026-12-15", 5)], hour: 17, tz: DUBAI, now });
  assert.equal(plan.day, "2026-12-16");
});

test("overdue cards remind at the next hour", () => {
  const now = Date.parse("2026-12-15T08:00:00Z");
  const plan = nextReminder({ entries: [entry("2026-12-01", 3)], hour: 17, tz: DUBAI, now });
  assert.equal(plan.day, "2026-12-15");
});

test("cards due later wait for their day", () => {
  const now = Date.parse("2026-12-15T08:00:00Z");
  const plan = nextReminder({ entries: [entry("2026-12-20", 4), entry("2026-12-18", 2)], hour: 17, tz: DUBAI, now });
  assert.deepEqual(plan, { day: "2026-12-18", at: Date.parse("2026-12-18T13:00:00Z") });
});

test("at most one reminder a day", () => {
  const now = Date.parse("2026-12-15T08:00:00Z");
  const plan = nextReminder({ entries: [entry("2026-12-10", 3)], hour: 17, tz: DUBAI, now, lastSentDay: "2026-12-15" });
  assert.equal(plan.day, "2026-12-16");
});

test("dueBy counts everything due on or before the day", () => {
  const entries = [entry("2026-12-14", 2), entry("2026-12-15", 3), entry("2026-12-16", 7)];
  assert.equal(dueBy(entries, "2026-12-15"), 5);
});

test("the message names the kit with the most cards due and links to it", () => {
  const entries = [
    entry("2026-12-14", 2, "bio", "Biology Ch. 2"),
    entry("2026-12-15", 9, "chem", "Chemistry"),
    entry("2026-12-15", 3, "bio", "Biology Ch. 2"),
    entry("2026-12-20", 50, "phys", "Physics"),
  ];
  assert.deepEqual(reminderMessage(entries, "2026-12-15"), {
    title: "14 flashcards due",
    body: "Chemistry and 1 other kit. A few minutes now keeps them fresh.",
    url: "/?review=chem",
    count: 14,
  });
});

test("the message for a single kit and a single card", () => {
  const msg = reminderMessage([entry("2026-12-15", 1, "bio", "Biology")], "2026-12-15");
  assert.equal(msg.title, "1 flashcard due");
  assert.equal(msg.body, "Biology. A few minutes now keeps them fresh.");
});

test("no message when nothing is due yet", () => {
  assert.equal(reminderMessage([entry("2026-12-20", 4)], "2026-12-15"), null);
});

test("dueEntries counts only started cards, grouped by kit and day, earliest first", () => {
  const kits = [
    {
      id: "a",
      kit: { title: "**Cells** and $H_2O$", flashcards: [{ id: "1" }, { id: "2" }, { id: "3" }, { id: "4" }] },
      srs: { 1: { due: "2026-12-16" }, 2: { due: "2026-12-16" }, 3: { due: "2026-12-14" } }, // 4 is new
    },
    { id: "b", kit: { title: "Unopened", flashcards: [{ id: "x" }] } },
  ];
  assert.deepEqual(dueEntries(kits), [
    { kit: "a", title: "Cells and H_2O", day: "2026-12-14", count: 1 },
    { kit: "a", title: "Cells and H_2O", day: "2026-12-16", count: 2 },
  ]);
});

test("dueEntries ignores broken dates and caps the list", () => {
  const cards = Array.from({ length: 600 }, (_, i) => ({ id: String(i) }));
  const srs = Object.fromEntries(
    cards.map((c, i) => [c.id, { due: i === 0 ? "garbage" : `2027-${String((i % 12) + 1).padStart(2, "0")}-${String((i % 28) + 1).padStart(2, "0")}` }]),
  );
  const out = dueEntries([{ id: "k", kit: { title: "Big", flashcards: cards }, srs }]);
  assert.ok(out.length <= MAX_DUE_ENTRIES);
  assert.ok(out.every((e) => isValidDay(e.day)));
});

test("plainTitle strips formatting and shortens long titles", () => {
  assert.equal(plainTitle("**Photosynthesis**"), "Photosynthesis");
  assert.equal(plainTitle(""), "Your study kit");
  assert.equal(plainTitle("x".repeat(200)).length, 80);
});
