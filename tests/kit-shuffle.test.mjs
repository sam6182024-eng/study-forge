import { test } from "node:test";
import assert from "node:assert/strict";
import { normaliseKit, shuffleOptions } from "../lib/schema.ts";

const question = (n, correctIndex = 1) => ({
  id: `q${n}`,
  question: `Question number ${n} about photosynthesis?`,
  options: [`wrong a${n}`, `right ${n}`, `wrong c${n}`, `wrong d${n}`].map((o, i) => (i === correctIndex ? `right ${n}` : o)),
  correctIndex,
  explanation: "Because.",
  topic: "",
});

test("shuffling keeps the right answer and every option", () => {
  for (let n = 0; n < 50; n++) {
    const q = question(n);
    const s = shuffleOptions(q);
    assert.equal(s.options[s.correctIndex], q.options[q.correctIndex]);
    assert.deepEqual([...s.options].sort(), [...q.options].sort());
  }
});

test("the same question always gets the same order", () => {
  assert.deepEqual(shuffleOptions(question(7)), shuffleOptions(question(7)));
});

test("answers that models put second end up spread over every position", () => {
  const counts = [0, 0, 0, 0];
  for (let n = 0; n < 400; n++) counts[shuffleOptions(question(n)).correctIndex]++;
  for (const c of counts) assert.ok(c > 60 && c < 140, `uneven: ${counts}`);
});

test("options that point at the others keep their places", () => {
  const q = { ...question(1), options: ["Light", "Water", "Carbon dioxide", "All of the above"], correctIndex: 3 };
  assert.deepEqual(shuffleOptions(q), q);
});

test("a new kit's exam and mini quizzes are shuffled", () => {
  const quiz = Array.from({ length: 40 }, (_, n) => question(n));
  const kit = normaliseKit(
    {
      title: "T",
      summary: { tldr: "x", sections: [{ heading: "H", bullets: ["b"], processFlow: "" }], confusedTerms: [], memoryTricks: [], keyTerms: [] },
      flashcards: [{ id: "f", front: "a", back: "b" }],
      quiz,
      learningPoints: [{ id: "LP-1", number: 1, title: "t", objective: "o", keyExplanation: "k", example: "e", miniQuiz: quiz.slice(0, 3) }],
    },
    "standard",
  );
  assert.ok(kit.quiz.some((q) => q.correctIndex !== 1));
  for (const q of [...kit.quiz, ...kit.learningPoints[0].miniQuiz]) assert.match(q.options[q.correctIndex], /^right /);
});
