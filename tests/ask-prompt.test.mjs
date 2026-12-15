import { test } from "node:test";
import assert from "node:assert/strict";
import { askPrompt, focusedContext, kitContext, FOCUS_CONTEXT_CHARS } from "../lib/ai/ask-prompt.ts";
import { SAMPLE_KIT } from "../lib/sample-kit.ts";

/** The sample kit padded past the focus budget with cards about something else. */
const bigKit = {
  ...SAMPLE_KIT,
  flashcards: [
    ...SAMPLE_KIT.flashcards,
    ...Array.from({ length: 120 }, (_, i) => ({
      id: `v${i}`,
      front: `Volcano fact ${i}: what pushes magma up through the crust?`,
      back: "Pressure from dissolved gases and the heat of the mantle.",
    })),
  ],
};
const calvin = SAMPLE_KIT.summary.sections.find((s) => s.heading === "The Calvin cycle");
const calvinFocus = [calvin.heading, ...calvin.bullets.map((b) => `- ${b}`)].join("\n");

test("a short kit is sent whole, even for Explain more", () => {
  const small = { ...SAMPLE_KIT, flashcards: SAMPLE_KIT.flashcards.slice(0, 3), quiz: SAMPLE_KIT.quiz.slice(0, 3) };
  assert.ok(kitContext(small).length <= FOCUS_CONTEXT_CHARS);
  assert.equal(focusedContext(small, calvinFocus), kitContext(small));
  assert.ok(askPrompt(small, "Explain this more simply.", calvinFocus).startsWith("STUDY KIT:\n"));
});

test("Explain more on a big kit sends the matching parts, within the budget", () => {
  const whole = kitContext(bigKit);
  const focused = focusedContext(bigKit, calvinFocus);
  assert.ok(whole.length > FOCUS_CONTEXT_CHARS * 2);
  assert.ok(focused.length <= FOCUS_CONTEXT_CHARS, `${focused.length} chars`);
  assert.match(focused, /^TITLE: /);
  assert.match(focused, /SECTION: The Calvin cycle/);
  assert.doesNotMatch(focused, /Volcano/);
  const prompt = askPrompt(bigKit, "Explain this more simply.", calvinFocus);
  assert.match(prompt, /^STUDY KIT \(only the parts that match what the student is looking at\):/);
  assert.match(prompt, /THE PART OF THE KIT THE STUDENT IS LOOKING AT:\n<<<\nThe Calvin cycle/);
});

test("kept parts stay in kit order, each list heading once", () => {
  const focused = focusedContext(bigKit, calvinFocus);
  const order = ["SECTION:", "FLASHCARDS:", "EXAM QUESTIONS:"].map((h) => focused.indexOf(h)).filter((i) => i >= 0);
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
  assert.equal(focused.split("FLASHCARDS:").length - 1, focused.includes("FLASHCARDS:") ? 1 : 0);
});

test("when nothing matches, or there is no focus, the whole kit is sent", () => {
  assert.equal(focusedContext(bigKit, "zzqx qqzv"), kitContext(bigKit));
  assert.ok(askPrompt(bigKit, "What is a volcano?", undefined).startsWith(`STUDY KIT:\n<<<\n${kitContext(bigKit)}`));
});
