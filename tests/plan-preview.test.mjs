/** Unit tests for the home page's study plan preview (lib/plan-preview.ts). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { previewPlan } from "../lib/plan-preview.ts";
import { addDays } from "../lib/srs.ts";
import { SAMPLE_KIT } from "../lib/sample-kit.ts";

const TODAY = "2027-01-04";

test("the preview has one day per day up to and including the test day", () => {
  const days = previewPlan(SAMPLE_KIT, TODAY, 7);
  assert.equal(days.length, 8);
  assert.equal(days[0].day, TODAY);
  assert.equal(days[0].daysLeft, 7);
  assert.equal(days.at(-1).day, addDays(TODAY, 7));
  assert.equal(days.at(-1).daysLeft, 0);
});

test("every new card and mastery point is started before the final review", () => {
  const days = previewPlan(SAMPLE_KIT, TODAY, 7);
  const before = days.filter((d) => !d.finalReview);
  assert.equal(
    before.reduce((n, d) => n + d.newCards, 0),
    SAMPLE_KIT.flashcards.length,
  );
  assert.equal(
    before.reduce((n, d) => n + d.points, 0),
    SAMPLE_KIT.learningPoints.length,
  );
  for (const d of days.filter((x) => x.finalReview)) assert.equal(d.newCards, 0);
});

test("the last days are the final review, with practice exams in the last week", () => {
  const days = previewPlan(SAMPLE_KIT, TODAY, 7);
  assert.ok(days.at(-1).finalReview);
  assert.ok(!days[0].finalReview);
  assert.ok(days.some((d) => d.practice), "a practice exam is suggested");
  assert.ok(days.slice(1).some((d) => d.dueCards > 0), "studied cards come back");
});

test("the preview leaves the kit itself untouched", () => {
  const before = JSON.stringify(SAMPLE_KIT);
  previewPlan(SAMPLE_KIT, TODAY, 7);
  assert.equal(JSON.stringify(SAMPLE_KIT), before);
});
