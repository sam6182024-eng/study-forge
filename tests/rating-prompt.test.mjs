/**
 * Unit tests for the "How helpful was StudyForge?" rating: when it may be shown (lib/rating-prompt.ts),
 * what the server accepts (lib/feedback-events.ts), the anonymous code it's stored with
 * (lib/feedback-store.ts) and the admin totals (lib/rating-summary.ts).
 */
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";

class FakeStorage {
  constructor() {
    this.map = new Map();
  }
  getItem(k) {
    return this.map.has(k) ? this.map.get(k) : null;
  }
  setItem(k, v) {
    this.map.set(k, String(v));
  }
  removeItem(k) {
    this.map.delete(k);
  }
}

const storage = new FakeStorage();
globalThis.localStorage = storage;
globalThis.window = { addEventListener() {}, removeEventListener() {} };
Object.defineProperty(globalThis, "navigator", {
  value: { storage: { persist: async () => true }, userAgent: "node", platform: "node", maxTouchPoints: 0 },
  configurable: true,
});

const store = await import("../lib/store.ts");
const prompt = await import("../lib/rating-prompt.ts");
const { SAMPLE_KIT, SAMPLE_SOURCE } = await import("../lib/sample-kit.ts");
const { feedbackRequestSchema } = await import("../lib/feedback-events.ts");
const { anonymousStudent } = await import("../lib/feedback-store.ts");
const { summariseRatings, weekStart } = await import("../lib/rating-summary.ts");

const DAY = 24 * 60 * 60 * 1000;
const NOTES = ["notes.pdf"];
const due = (now = Date.now()) => prompt.ratingDue(prompt.readRatingState(), prompt.hasOwnKit(), now);
const reviewCards = (n, sources = NOTES) => {
  for (let i = 0; i < n; i++) prompt.noteRatingActivity("flashcards", sources);
};

beforeEach(() => storage.map.clear());

test("making a kit alone doesn't bring up the rating", () => {
  store.saveKit(SAMPLE_KIT, NOTES);
  assert.equal(prompt.hasOwnKit(), true);
  assert.equal(due(), false);
});

test("it's due after 5 flashcard reviews, not 4", () => {
  store.saveKit(SAMPLE_KIT, NOTES);
  reviewCards(4);
  assert.equal(due(), false);
  reviewCards(1);
  assert.equal(due(), true);
  assert.equal(prompt.readRatingState().activity, "flashcards");
});

test("it's due after one finished practice exam", () => {
  store.saveKit(SAMPLE_KIT, NOTES);
  prompt.noteRatingActivity("exam", NOTES);
  assert.equal(due(), true);
  assert.equal(prompt.readRatingState().activity, "exam");
});

test("studying before making a kit, or on the sample or a classmate's shared kit only, doesn't count", () => {
  reviewCards(10);
  prompt.noteRatingActivity("exam", NOTES);
  assert.equal(prompt.readRatingState().cards, 0, "no kit of their own yet");
  store.saveKit(SAMPLE_KIT, [SAMPLE_SOURCE]);
  store.saveKit(SAMPLE_KIT, ["Shared kit"]);
  assert.equal(prompt.hasOwnKit(), false);
  store.saveKit(SAMPLE_KIT, NOTES);
  reviewCards(10, [SAMPLE_SOURCE]);
  assert.equal(due(), false, "reviews on the sample kit don't count");
  reviewCards(5, ["Shared kit"]);
  assert.equal(due(), true, "a classmate's kit counts once the student has their own");
});

test("Maybe later waits 14 days, then needs a new study session", () => {
  store.saveKit(SAMPLE_KIT, NOTES);
  reviewCards(5);
  const now = Date.now();
  prompt.markRatingLater(now);
  assert.equal(due(now + 13 * DAY), false);
  assert.equal(due(now + 15 * DAY), false, "the old session was used up");
  reviewCards(5);
  assert.equal(due(now + 13 * DAY), false, "still waiting");
  assert.equal(due(now + 14 * DAY), true);
});

test("sending a rating waits 30 days", () => {
  store.saveKit(SAMPLE_KIT, NOTES);
  prompt.noteRatingActivity("exam", NOTES);
  const now = Date.now();
  prompt.markRatingSent(null, now);
  prompt.noteRatingActivity("exam", NOTES);
  assert.equal(due(now + 29 * DAY), false);
  assert.equal(due(now + 30 * DAY), true);
});

test("shown but not answered (a reload) doesn't show again the same day", () => {
  store.saveKit(SAMPLE_KIT, NOTES);
  prompt.noteRatingActivity("exam", NOTES);
  const now = Date.now();
  prompt.markRatingShown(now);
  assert.equal(due(now + 60 * 1000), false);
  assert.equal(due(now + DAY), true);
});

test("a rating that couldn't be sent is kept to send later", () => {
  prompt.markRatingSent({ rating: 4, comment: "More cards", activity: "exam" });
  assert.deepEqual(prompt.readRatingState().pending, { rating: 4, comment: "More cards", activity: "exam" });
  prompt.clearPendingRating();
  assert.equal(prompt.readRatingState().pending, null);
  const wait = prompt.readRatingState().nextAt;
  prompt.keepPendingRating({ rating: 2, activity: "flashcards" });
  assert.equal(prompt.readRatingState().pending.rating, 2, "a retry that fails again keeps it");
  assert.equal(prompt.readRatingState().nextAt, wait, "without changing the wait");
});

test("unreadable saved state starts fresh instead of breaking", () => {
  storage.setItem("studyforge:rating-prompt", "{not json");
  assert.deepEqual(prompt.readRatingState(), { cards: 0, exams: 0, activity: null, nextAt: 0, pending: null });
});

test("it is never due while a card session, exam or mini-quiz is open", () => {
  assert.equal(prompt.isStudying(), false);
  prompt.setStudying(true);
  assert.equal(prompt.isStudying(), true);
  prompt.setStudying(false);
  prompt.setStudying(false);
  assert.equal(prompt.isStudying(), false, "never below zero");
});

test("the server accepts ratings 1 to 5, with or without a comment", () => {
  for (const rating of [1, 2, 3, 4, 5]) {
    assert.equal(feedbackRequestSchema.safeParse({ type: "rating", rating, activity: "flashcards" }).success, true, `rating ${rating}`);
  }
  const blank = feedbackRequestSchema.parse({ type: "rating", rating: 3, comment: "   ", activity: "exam" });
  assert.equal(blank.comment, undefined, "an empty comment is left out");
  const kept = feedbackRequestSchema.parse({ type: "rating", rating: 5, comment: " Loved the cards ", activity: "exam" });
  assert.equal(kept.comment, "Loved the cards");
});

test("the server refuses ratings outside 1 to 5 and comments that are too long", () => {
  const bad = [
    { type: "rating", rating: 0, activity: "exam" },
    { type: "rating", rating: 6, activity: "exam" },
    { type: "rating", rating: 2.5, activity: "exam" },
    { type: "rating", rating: 4 },
    { type: "rating", rating: 4, activity: "mastery" },
    { type: "rating", rating: 4, activity: "exam", comment: "x".repeat(1001) },
  ];
  for (const body of bad) assert.equal(feedbackRequestSchema.safeParse(body).success, false, JSON.stringify(body).slice(0, 60));
});

test("the anonymous code is the same for one student, different for another, and never made from an IP", () => {
  const a = anonymousStudent("device:11111111-2222-4333-8444-555555555555");
  assert.equal(a, anonymousStudent("device:11111111-2222-4333-8444-555555555555"));
  assert.notEqual(a, anonymousStudent("device:66666666-2222-4333-8444-555555555555"));
  assert.notEqual(a, anonymousStudent("user:abc"));
  assert.ok(!a.includes("1111"), "doesn't contain the ID");
  assert.equal(anonymousStudent("203.0.113.9"), undefined);
});

test("the admin summary counts, averages and groups ratings by week", () => {
  const now = Date.parse("2026-12-16T12:00:00Z"); // a Wednesday
  const at = (daysAgo) => new Date(now - daysAgo * DAY).toISOString();
  const s = summariseRatings(
    [
      { type: "rating", rating: 5, activity: "exam", at: at(0), student: "a", comment: "Great" },
      { type: "rating", rating: 4, activity: "flashcards", at: at(1), student: "a" },
      { type: "rating", rating: 2, activity: "flashcards", at: at(9), student: "b", comment: "Too long" },
      { type: "rating", rating: 9, activity: "exam", at: at(0), student: "c" },
    ],
    now,
  );
  assert.equal(s.total, 3, "an impossible rating is ignored");
  assert.equal(s.average, 11 / 3);
  assert.deepEqual(s.distribution, [0, 1, 0, 1, 1]);
  assert.equal(s.students, 2);
  assert.deepEqual(s.byActivity, { flashcards: 2, exam: 1 });
  assert.equal(s.trend.length, 8);
  assert.deepEqual(s.trend.at(-1), { start: "2026-12-14", count: 2, average: 4.5 });
  assert.deepEqual(s.trend.at(-2), { start: "2026-12-07", count: 1, average: 2 });
  assert.equal(s.trend.at(-3).average, null);
  assert.deepEqual(s.recentComments.map((r) => r.comment), ["Great", "Too long"]);
  assert.equal(weekStart(Date.parse("2026-12-20T23:00:00Z")), "2026-12-14", "Sunday belongs to the week before");
});

test("no ratings yet gives an empty summary", () => {
  const s = summariseRatings([]);
  assert.equal(s.total, 0);
  assert.equal(s.average, null);
  assert.deepEqual(s.recentComments, []);
});
