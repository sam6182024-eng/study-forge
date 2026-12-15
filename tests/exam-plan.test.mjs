/** Unit tests for the exam planner (lib/exam-plan.ts) and exam-aware due dates (lib/srs.ts). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { addDays, dueCards, effectiveDue, localDay, nextDueDay, shortDays } from "../lib/srs.ts";
import { examKey } from "../lib/store.ts";
import {
  cleanExamName,
  examDateProblem,
  examGroups,
  planFor,
  readiness,
  withExamDues,
} from "../lib/exam-plan.ts";
import { SAMPLE_KIT } from "../lib/sample-kit.ts";

const TODAY = "2027-01-04";
/** Noon on a local day, as a timestamp. */
const at = (day) => new Date(`${day}T12:00:00`).getTime();
const card = (due, reviewedOn, box = 3) => ({ box, due, reviewedAt: at(reviewedOn) });

let n = 0;
/** A saved kit with `cards` flashcards and `points` learning points. */
function kit({ cards = 10, points = 4, srs = {}, mastery, quizResult, exam } = {}) {
  n++;
  const base = SAMPLE_KIT;
  const flashcards = Array.from({ length: cards }, (_, i) => ({ ...base.flashcards[0], id: `f${i + 1}` }));
  const learningPoints = Array.from({ length: points }, (_, i) => ({ ...base.learningPoints[0], id: `LP-${i + 1}`, number: i + 1 }));
  return {
    id: `kit-${n}`,
    createdAt: n,
    sourceNames: ["notes.pdf"],
    kit: { ...base, title: `Kit ${n}`, flashcards, learningPoints },
    review: [],
    srs,
    mastery,
    quizResult,
    exam,
  };
}
const groupOf = (...kits) => examGroups(kits)[0];

test("without a test, cards come back on their own due date", () => {
  const s = card("2027-01-20", "2027-01-01");
  assert.equal(effectiveDue(s, TODAY), "2027-01-20");
  assert.equal(effectiveDue(s, TODAY, "2026-12-20"), "2027-01-20", "a test that has passed changes nothing");
});

test("a card that would skip the final review comes back when it starts", () => {
  const exam = "2027-01-15"; // final review: 13th, 14th, 15th
  assert.equal(effectiveDue(card("2027-01-20", "2027-01-01"), TODAY, exam), "2027-01-13");
  assert.equal(effectiveDue(card("2027-01-10", "2027-01-01"), TODAY, exam), "2027-01-10", "already due before it");
  assert.equal(effectiveDue(card("2027-01-30", "2027-01-13"), "2027-01-13", exam), "2027-01-30", "already reviewed in it");
});

test("in the final review, every card not seen since it began is due", () => {
  const exam = "2027-01-15";
  const srs = { f1: card("2027-02-01", "2027-01-02"), f2: card("2027-02-01", "2027-01-14") };
  const cards = [{ id: "f1" }, { id: "f2" }, { id: "f3" }];
  assert.deepEqual(dueCards(cards, srs, "2027-01-14", exam).map((c) => c.id), ["f1", "f3"]);
  assert.deepEqual(dueCards(cards, srs, "2027-01-10", exam).map((c) => c.id), ["f3"], "before it, only new cards");
  assert.equal(nextDueDay(cards, srs, "2027-01-10", exam), "2027-01-13");
});

test("reminders hear about the final review too", () => {
  const k = kit({ srs: { f1: card("2027-02-01", "2027-01-02") }, exam: { name: "Bio", date: "2027-01-15" } });
  assert.equal(withExamDues([k], TODAY)[0].srs.f1.due, "2027-01-13");
  const plain = kit({ srs: { f1: card("2027-02-01", "2027-01-02") } });
  assert.equal(withExamDues([plain], TODAY)[0], plain, "kits without a test are untouched");
});

test("kits are grouped by test, soonest first, ignoring case and spacing in the name", () => {
  const a = kit({ exam: { name: "Biology test", date: "2027-01-20" } });
  const b = kit({ exam: { name: "biology  TEST", date: "2027-01-20" } });
  const c = kit({ exam: { name: "Chemistry", date: "2027-01-10" } });
  const d = kit();
  const groups = examGroups([a, b, c, d]);
  assert.deepEqual(groups.map((g) => [g.name, g.kits.length]), [["Chemistry", 1], ["Biology test", 2]]);
  assert.equal(examKey({ name: " Biology  Test ", date: "2027-01-20" }), examKey({ name: "biology test", date: "2027-01-20" }));
});

test("new cards and mastery points are spread over the days before the final review", () => {
  const exam = { name: "Bio", date: addDays(TODAY, 12) }; // 10 days to start everything
  const plan = planFor(groupOf(kit({ cards: 25, points: 4, exam })), TODAY);
  assert.equal(plan.daysLeft, 12);
  assert.equal(plan.finalReview, false);
  assert.equal(plan.totals.newToday, 3, "25 cards over 10 days");
  assert.equal(plan.totals.pointsToday, 1, "4 points over 10 days");
  assert.equal(plan.practice, null, "no practice exam yet with 12 days to go");
  assert.equal(plan.doneToday, false);
});

test("close to the test, whatever is left is for today", () => {
  const exam = { name: "Bio", date: addDays(TODAY, 1) };
  const plan = planFor(groupOf(kit({ cards: 12, points: 3, exam })), TODAY);
  assert.equal(plan.finalReview, true);
  assert.equal(plan.totals.newToday, 12);
  assert.equal(plan.totals.pointsToday, 3);
});

test("practice exams: a first one in the last week, then every few days, then a final run", () => {
  const exam = { name: "Bio", date: addDays(TODAY, 6) };
  const never = planFor(groupOf(kit({ exam })), TODAY);
  assert.deepEqual(never.practice?.reason, "first");

  const result = (day) => ({ correct: 7, total: 10, missedIds: [], takenAt: at(day) });
  const recent = planFor(groupOf(kit({ exam, quizResult: result(addDays(TODAY, -1)) })), TODAY);
  assert.equal(recent.practice, null, "took one yesterday");
  const older = planFor(groupOf(kit({ exam, quizResult: result(addDays(TODAY, -3)) })), TODAY);
  assert.equal(older.practice?.reason, "check");

  const soon = { name: "Bio", date: addDays(TODAY, 1) };
  const final = planFor(groupOf(kit({ exam: soon, quizResult: result(addDays(TODAY, -2)) })), TODAY);
  assert.equal(final.practice?.reason, "final");
});

test("readiness grows with cards known, points mastered and the latest exam", () => {
  assert.equal(readiness([kit()]), 0);
  const mastered = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`f${i + 1}`, card("2027-02-01", TODAY, 3)]));
  const points = Object.fromEntries(Array.from({ length: 4 }, (_, i) => [`LP-${i + 1}`, { correct: 3, total: 3, attemptedAt: 1 }]));
  const exam = { correct: 10, total: 10, missedIds: [], takenAt: 1 };
  assert.equal(readiness([kit({ srs: mastered })]), 40);
  assert.equal(readiness([kit({ srs: mastered, mastery: points })]), 70);
  assert.equal(readiness([kit({ srs: mastered, mastery: points, quizResult: exam })]), 100);
});

test("a day with nothing left to do says so", () => {
  const exam = { name: "Bio", date: addDays(TODAY, 20) };
  const allSeen = Object.fromEntries(Array.from({ length: 5 }, (_, i) => [`f${i + 1}`, card("2027-01-10", TODAY)]));
  const points = { "LP-1": { correct: 3, total: 3, attemptedAt: 1 } };
  const plan = planFor(groupOf(kit({ cards: 5, points: 1, srs: allSeen, mastery: points, exam })), TODAY);
  assert.equal(plan.doneToday, true);
});

test("test names and dates are checked", () => {
  assert.equal(cleanExamName("  Biology\n test  "), "Biology test");
  assert.equal(cleanExamName("   "), null);
  assert.equal(cleanExamName("x".repeat(100)).length, 60);
  assert.equal(examDateProblem("", TODAY), "Pick the test's date.");
  assert.match(examDateProblem("2027-01-03", TODAY), /passed/);
  assert.equal(examDateProblem(TODAY, TODAY), null, "a test today is fine");
  assert.match(examDateProblem("2028-06-01", TODAY), /within the next year/);
  assert.equal(localDay(new Date(at(TODAY))), TODAY);
});

test("a planned test syncs: the newer copy of a kit brings its test along", async () => {
  const { mergeKit } = await import("../lib/kit-merge.ts");
  const older = { ...kit(), updatedAt: 1 };
  const newer = { ...older, exam: { name: "Bio", date: "2027-01-15" }, updatedAt: 2 };
  assert.deepEqual(mergeKit(older, newer).exam, { name: "Bio", date: "2027-01-15" });
  const removed = { ...older, updatedAt: 3 };
  assert.equal(mergeKit(newer, removed).exam, undefined, "taking a plan off syncs too");
});

test("rating buttons say when a card comes back in words, not shorthand like 1d", () => {
  assert.equal(shortDays(0), "today");
  assert.equal(shortDays(1), "tomorrow");
  assert.equal(shortDays(3), "in 3 days");
});
