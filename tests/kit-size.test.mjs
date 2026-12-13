import { test } from "node:test";
import assert from "node:assert/strict";
import { countsFor, countsForPages, filesPrompt, textPrompt } from "../lib/ai/prompt.ts";
import { KIT_LIMITS } from "../lib/schema.ts";

const words = (n) => "word ".repeat(n);

test("short notes get each range's minimum, long ones its maximum", () => {
  assert.deepEqual(countsFor("standard", words(80)), { quiz: 15, flashcards: 14, learningPoints: 4 });
  assert.deepEqual(countsFor("standard", words(5000)), { quiz: 20, flashcards: 25, learningPoints: 8 });
  assert.deepEqual(countsFor("cram", words(80)), { quiz: 10, flashcards: 10, learningPoints: 3 });
  assert.deepEqual(countsFor("cram", words(5000)), { quiz: 15, flashcards: 15, learningPoints: 5 });
});

test("counts grow with the material and stay within the kit's limits", () => {
  let last = countsFor("standard", words(0));
  for (let n = 100; n <= 3000; n += 100) {
    const c = countsFor("standard", words(n));
    assert.ok(c.quiz >= last.quiz && c.flashcards >= last.flashcards && c.learningPoints >= last.learningPoints);
    assert.ok(c.quiz <= KIT_LIMITS.quiz && c.flashcards <= KIT_LIMITS.flashcards && c.learningPoints <= KIT_LIMITS.learningPoints);
    last = c;
  }
});

test("photo kits scale with pages: one page gets the minimum, five or more the maximum", () => {
  assert.deepEqual(countsForPages("standard", 1), countsFor("standard", words(10)));
  assert.deepEqual(countsForPages("standard", 5), countsFor("standard", words(5000)));
  assert.deepEqual(countsForPages("standard", 15), countsForPages("standard", 5));
});

test("the user message names the exact counts", () => {
  assert.match(textPrompt(words(80), ["notes.txt"], "", "standard"), /Make exactly 14 flashcards, 15 quiz questions and 4 learning points/);
  assert.match(filesPrompt(["a.jpg", "b.jpg"], 2, "cram"), /these 2 file\(s\): a\.jpg, b\.jpg\. Make exactly 11 flashcards/);
  // Without a detail level the text prompt is as before.
  assert.doesNotMatch(textPrompt(words(80), []), /Make exactly/);
});

test("the focus reminder still follows the counts", () => {
  assert.match(filesPrompt(["a.jpg"], 1, "standard", "enzymes"), /learning points \(each with 3 mini-quiz questions\)\. Focus the whole kit on "enzymes"/);
});

test("the admin page reads kits made, failed tries and waiting time per model", async () => {
  const { modelsOf } = await import("../lib/stats.ts");
  assert.deepEqual(
    modelsOf({
      kits: "5",
      "model:gemini-3.5-flash-lite": "4",
      "model:google/gemma-4-31b-it:free": "1",
      "failed:google/gemma-4-31b-it:free": "3",
      "waited:google/gemma-4-31b-it:free": "75",
    }),
    {
      "gemini-3.5-flash-lite": { made: 4, failed: 0, waited: 0 },
      "google/gemma-4-31b-it:free": { made: 1, failed: 3, waited: 75 },
    },
  );
});
