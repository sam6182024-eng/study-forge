/** Unit tests for mock exams across a test's kits (lib/mock-exam.ts). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { mockQuestions, pickBalanced, resultsByKit, splitMockId } from "../lib/mock-exam.ts";
import { SAMPLE_KIT } from "../lib/sample-kit.ts";

/** A saved kit with `n` quiz questions (ids q1..qn, topics alternating A and B). */
function kit(id, n) {
  const quiz = Array.from({ length: n }, (_, i) => ({
    ...SAMPLE_KIT.quiz[0],
    id: `q${i + 1}`,
    correctIndex: 0,
    topic: i % 2 ? "B" : "A",
  }));
  return { id, createdAt: 1, sourceNames: [], kit: { ...SAMPLE_KIT, title: `Kit ${id}`, quiz }, review: [] };
}

/** A predictable stand-in for Math.random. */
function seeded(seed = 1) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
}

test("questions from different kits get ids unique across them", () => {
  const qs = mockQuestions([kit("a", 3), kit("b", 3)]);
  assert.equal(qs.length, 6);
  assert.equal(new Set(qs.map((q) => q.id)).size, 6);
  assert.deepEqual(splitMockId(qs[4].id), { kitId: "b", questionId: "q2" });
  assert.equal(qs[4].kitTitle, "Kit b");
  assert.equal(splitMockId("q1"), null);
});

test("questions are shared out evenly, so a big kit can't crowd out a small one", () => {
  const qs = mockQuestions([kit("big", 30), kit("small", 6)]);
  const count = (picked, id) => picked.filter((q) => q.kitId === id).length;

  const ten = pickBalanced(qs, 10, seeded(3));
  assert.equal(ten.length, 10);
  assert.deepEqual([count(ten, "big"), count(ten, "small")], [5, 5]);

  const twenty = pickBalanced(qs, 20, seeded(5));
  assert.deepEqual([count(twenty, "big"), count(twenty, "small")], [14, 6], "the small kit gives all it has");
  assert.equal(new Set(twenty.map((q) => q.id)).size, 20, "no question twice");

  assert.equal(pickBalanced(qs, 100, seeded(7)).length, 36, "never more than there are");
});

test("the result is split into each kit's own part, in its own question ids", () => {
  const qs = mockQuestions([kit("a", 4), kit("b", 2)]);
  const answers = Object.fromEntries(qs.map((q) => [q.id, 0])); // all right...
  answers["a~q2"] = 1; // ...but one in kit a
  answers["b~q1"] = 3; // and one in kit b
  const parts = resultsByKit(qs, answers);
  assert.deepEqual(
    parts.map((p) => [p.kitId, p.result.correct, p.result.total, p.result.missedIds]),
    [
      ["a", 3, 4, ["q2"]],
      ["b", 1, 2, ["q1"]],
    ],
  );
  assert.deepEqual(parts[0].result.topics, { A: { correct: 2, total: 2 }, B: { correct: 1, total: 2 } });
});

test("an unanswered question counts as missed", () => {
  const qs = mockQuestions([kit("a", 2)]);
  const [part] = resultsByKit(qs, { "a~q1": 0 });
  assert.deepEqual(part.result.missedIds, ["q2"]);
});
