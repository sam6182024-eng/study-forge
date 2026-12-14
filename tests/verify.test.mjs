/** Unit tests for the answer double-check's rules (lib/ai/verify.ts). The model call itself isn't tested here. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { applyVerdicts, checkItems, letterIndex, MIN_CHECKED_QUIZ } from "../lib/ai/verify.ts";
import { SAMPLE_KIT } from "../lib/sample-kit.ts";

/** The checker agrees with every answer, except where `overrides` says otherwise. */
function verdicts(kit, overrides = {}) {
  return checkItems(kit).map((item) => ({
    key: item.key,
    answer: item.key in overrides ? overrides[item.key] : item.correctIndex,
  }));
}

/** An answer the kit doesn't mark as correct. */
const wrong = (kit, key) => {
  const item = checkItems(kit).find((i) => i.key === key);
  return (item.correctIndex + 1) % item.options.length;
};

test("every exam and mastery question is checked, each with its own key", () => {
  const items = checkItems(SAMPLE_KIT);
  const mini = SAMPLE_KIT.learningPoints.reduce((n, lp) => n + lp.miniQuiz.length, 0);
  assert.equal(items.length, SAMPLE_KIT.quiz.length + mini);
  assert.equal(new Set(items.map((i) => i.key)).size, items.length);
});

test("when the checker agrees with every answer, the kit is unchanged", () => {
  const result = applyVerdicts(SAMPLE_KIT, verdicts(SAMPLE_KIT));
  assert.equal(result.kit, SAMPLE_KIT);
  assert.deepEqual(result.dropped, []);
});

test("an exam question the checker answers differently is dropped", () => {
  const key = `q:${SAMPLE_KIT.quiz[2].id}`;
  const result = applyVerdicts(SAMPLE_KIT, verdicts(SAMPLE_KIT, { [key]: wrong(SAMPLE_KIT, key) }));
  assert.deepEqual(result.dropped, [key]);
  assert.equal(result.kit.quiz.length, SAMPLE_KIT.quiz.length - 1);
  assert.ok(!result.kit.quiz.some((q) => q.id === SAMPLE_KIT.quiz[2].id));
});

test("a question the checker calls ambiguous (no single right option) is dropped too", () => {
  const key = `q:${SAMPLE_KIT.quiz[0].id}`;
  const result = applyVerdicts(SAMPLE_KIT, verdicts(SAMPLE_KIT, { [key]: null }));
  assert.deepEqual(result.dropped, [key]);
});

test("a mastery question the checker disagrees with is dropped, and its point keeps the rest", () => {
  const lp = SAMPLE_KIT.learningPoints[1];
  const key = `m:${lp.id}:0`;
  const result = applyVerdicts(SAMPLE_KIT, verdicts(SAMPLE_KIT, { [key]: wrong(SAMPLE_KIT, key) }));
  assert.deepEqual(result.dropped, [key]);
  const after = result.kit.learningPoints.find((p) => p.id === lp.id);
  assert.equal(after.miniQuiz.length, lp.miniQuiz.length - 1);
  assert.equal(after.miniQuiz[0].question, lp.miniQuiz[1].question);
});

test("a mastery point never loses all of its questions", () => {
  const lp = SAMPLE_KIT.learningPoints[0];
  const overrides = Object.fromEntries(lp.miniQuiz.map((_, i) => [`m:${lp.id}:${i}`, null]));
  const result = applyVerdicts(SAMPLE_KIT, verdicts(SAMPLE_KIT, overrides));
  assert.equal(result.kit.learningPoints[0].miniQuiz.length, lp.miniQuiz.length);
});

test("the exam keeps at least the minimum number of questions", () => {
  // Disagree with just under a third of all questions, all of them exam questions.
  const total = checkItems(SAMPLE_KIT).length;
  const flag = Math.floor(total * 0.33);
  const overrides = Object.fromEntries(
    SAMPLE_KIT.quiz.slice(0, flag).map((q) => [`q:${q.id}`, wrong(SAMPLE_KIT, `q:${q.id}`)]),
  );
  const result = applyVerdicts(SAMPLE_KIT, verdicts(SAMPLE_KIT, overrides));
  assert.equal(result.kit.quiz.length, Math.max(MIN_CHECKED_QUIZ, SAMPLE_KIT.quiz.length - flag));
});

test("a checker that disagrees with more than a third of the answers is ignored", () => {
  const items = checkItems(SAMPLE_KIT);
  const overrides = Object.fromEntries(items.slice(0, Math.ceil(items.length * 0.4)).map((i) => [i.key, null]));
  const result = applyVerdicts(SAMPLE_KIT, verdicts(SAMPLE_KIT, overrides));
  assert.equal(result.kit, SAMPLE_KIT);
  assert.equal(result.kept, "too-many-disagreements");
});

test("questions the checker didn't answer are kept", () => {
  const partial = verdicts(SAMPLE_KIT).slice(0, 3);
  const result = applyVerdicts(SAMPLE_KIT, partial);
  assert.equal(result.kit, SAMPLE_KIT);
});

test("answer letters are read from the forms models actually write", () => {
  assert.equal(letterIndex("B", 4), 1);
  assert.equal(letterIndex("b.", 4), 1);
  assert.equal(letterIndex("C. It decreases", 4), 2);
  assert.equal(letterIndex("Option D", 4), 3);
  assert.equal(letterIndex("none", 4), null);
  assert.equal(letterIndex("NONE", 6), null, "not read as E");
  assert.equal(letterIndex("E", 4), null, "past the last option");
  assert.equal(letterIndex("", 4), null);
});
