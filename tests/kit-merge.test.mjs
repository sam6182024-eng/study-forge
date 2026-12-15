/** Unit tests for lib/kit-merge.ts: two devices' copies of a kit combine without losing progress. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { changedAt, mergeKit } from "../lib/kit-merge.ts";

const base = (over = {}) => ({
  id: "k1",
  createdAt: 1000,
  updatedAt: 1000,
  sourceNames: ["notes.pdf"],
  kit: { title: "Cells", flashcards: [{ id: "c1" }, { id: "c2" }, { id: "c3" }] },
  review: [],
  ...over,
});
const card = (box, reviewedAt) => ({ box, due: "2026-12-20", reviewedAt });

test("changedAt falls back to createdAt for kits saved before sync", () => {
  assert.equal(changedAt({ createdAt: 5 }), 5);
  assert.equal(changedAt({ createdAt: 5, updatedAt: 9 }), 9);
});

test("flashcard progress from both devices is kept, latest review per card", () => {
  const phone = base({ updatedAt: 3000, srs: { c1: card(2, 3000), c2: card(1, 1500) } });
  const laptop = base({ updatedAt: 2500, srs: { c2: card(3, 2500), c3: card(2, 2400) } });
  const merged = mergeKit(phone, laptop);
  assert.deepEqual(merged.srs, { c1: card(2, 3000), c2: card(3, 2500), c3: card(2, 2400) });
  assert.equal(merged.updatedAt, 3000);
});

test("the order of the two copies doesn't matter", () => {
  const a = base({ updatedAt: 3000, srs: { c1: card(2, 3000) }, mastery: { "LP-1": { correct: 1, total: 2, attemptedAt: 10 } } });
  const b = base({ updatedAt: 2000, srs: { c1: card(4, 2000), c2: card(1, 1900) }, mastery: { "LP-1": { correct: 2, total: 2, attemptedAt: 20 } } });
  assert.deepEqual(mergeKit(a, b), mergeKit(b, a));
});

test("the newer copy wins for flags and kit content; schedules of removed cards are dropped", () => {
  const newer = base({ updatedAt: 5000, review: ["c1"], kit: { title: "Cells", flashcards: [{ id: "c1" }, { id: "c2" }] } });
  const older = base({ updatedAt: 4000, review: ["c3"], srs: { c3: card(2, 3900), c1: card(1, 3800) } });
  const merged = mergeKit(newer, older);
  assert.deepEqual(merged.review, ["c1"]);
  assert.equal(merged.kit.flashcards.length, 2);
  assert.deepEqual(merged.srs, { c1: card(1, 3800) });
});

test("mini-quiz scores keep the latest attempt per learning point", () => {
  const a = base({ updatedAt: 2, mastery: { "LP-1": { correct: 1, total: 4, attemptedAt: 100 }, "LP-2": { correct: 3, total: 3, attemptedAt: 50 } } });
  const b = base({ updatedAt: 1, mastery: { "LP-1": { correct: 4, total: 4, attemptedAt: 200 } } });
  assert.deepEqual(mergeKit(a, b).mastery, {
    "LP-1": { correct: 4, total: 4, attemptedAt: 200 },
    "LP-2": { correct: 3, total: 3, attemptedAt: 50 },
  });
});

test("exams taken on both devices all stay in the history; the latest one is the result", () => {
  const exam = (takenAt, correct) => ({ takenAt, correct, total: 10 });
  const a = base({ updatedAt: 9, quizResult: { ...exam(300, 7), missedIds: ["q1"], history: [exam(100, 5), exam(300, 7)] } });
  const b = base({ updatedAt: 8, quizResult: { ...exam(200, 6), missedIds: ["q2"], history: [exam(100, 5), exam(200, 6)] } });
  const merged = mergeKit(a, b).quizResult;
  assert.deepEqual(merged.history.map((e) => e.takenAt), [100, 200, 300]);
  assert.equal(merged.takenAt, 300);
  assert.deepEqual(merged.missedIds, ["q1"]);
});

test("a timed exam keeps its time when merged; untimed and older exams stay as they were", () => {
  const untimed = { takenAt: 100, correct: 5, total: 10 };
  const timed = { takenAt: 300, correct: 7, total: 10, timeLimit: 600, timeUsed: 420 };
  const a = base({ updatedAt: 9, quizResult: { ...timed, missedIds: [], history: [untimed, timed] } });
  // Saved before exam history existed: no history list, no timing.
  const b = base({ updatedAt: 8, quizResult: { ...untimed, missedIds: ["q2"] } });
  // As saved (JSON drops the empty `topics` the merge leaves on older exams).
  const merged = JSON.parse(JSON.stringify(mergeKit(a, b).quizResult));
  assert.deepEqual(merged.history, [untimed, timed]);
  assert.equal(merged.timeUsed, 420);
  assert.equal("timeLimit" in merged.history[0], false);
});

test("questions from both devices are kept, but clearing them sticks", () => {
  const q = (id, askedAt) => ({ id, question: id, answer: "a", askedAt });
  const a = base({ updatedAt: 10, answers: [q("x", 1), q("y", 5)] });
  const b = base({ updatedAt: 9, answers: [q("x", 1), q("z", 7)] });
  assert.deepEqual(mergeKit(a, b).answers.map((x) => x.id), ["x", "y", "z"]);

  const cleared = base({ updatedAt: 20, answers: [], answersClearedAt: 20 });
  const merged = mergeKit(cleared, a);
  assert.deepEqual(merged.answers, []);
  assert.equal(merged.answersClearedAt, 20);
  // A question asked after the clear, on the other device, still arrives.
  const later = base({ updatedAt: 15, answers: [q("w", 25)] });
  assert.deepEqual(mergeKit(cleared, later).answers.map((x) => x.id), ["w"]);
});

test("merging a kit with itself changes nothing", () => {
  const k = base({ updatedAt: 7, srs: { c1: card(2, 7) }, answers: [{ id: "x", question: "q", answer: "a", askedAt: 3 }] });
  assert.deepEqual(mergeKit(k, structuredClone(k)), k);
});
