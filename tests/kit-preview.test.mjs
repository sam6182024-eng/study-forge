import { test } from "node:test";
import assert from "node:assert/strict";
import { previewFromPartial } from "../lib/kit-preview.ts";

const q = (n, options = ["a", "b", "c", "d"]) => ({ question: `Question ${n}?`, options });
const card = (n) => ({ front: `Front ${n}`, back: `Back ${n}` });

test("the question still being written isn't counted yet", () => {
  const writing = previewFromPartial({ summary: {}, flashcards: [card(1), card(2)], quiz: [q(1), q(2), q(3)] }, "standard");
  assert.deepEqual(writing.counts, { flashcards: 2, quiz: 2, learningPoints: 0 });
});

test("once the next part starts, the whole list counts", () => {
  const done = previewFromPartial({ summary: {}, flashcards: [card(1)], quiz: [q(1), q(2), q(3)], learningPoints: [{ title: "A" }] }, "standard");
  assert.deepEqual(done.counts, { flashcards: 1, quiz: 3, learningPoints: 0 });
});

test("the count never jumps back while the last question is half-written", () => {
  const steps = [
    [q(1), q(2), { question: "Question 3?" }],
    [q(1), q(2), q(3, ["a", "b"])],
    [q(1), q(2), { question: "Question 3?", options: ["a"] }],
    [q(1), q(2), q(3), { question: "Qu" }],
  ].map((quiz) => previewFromPartial({ summary: {}, flashcards: [card(1)], quiz }, "standard").counts.quiz);
  assert.deepEqual(steps, [2, 2, 2, 3]);
});
