import test from "node:test";
import assert from "node:assert/strict";
import { addPageRefs, pageFinder, withoutPageRefs, wordsOf } from "../lib/page-refs.ts";
import { storedKitSchema, upgradeStoredKit } from "../lib/schema.ts";

const PAGES = [
  "[Page 4]\nThe cell membrane controls what enters and leaves the cell. It is made of a phospholipid bilayer with proteins.",
  "[Page 5]\nMitochondria release energy from glucose in aerobic respiration, producing carbon dioxide, water and 36 ATP.",
  "[Page 6]\nChloroplasts absorb sunlight. In photosynthesis CO2 and water become glucose and oxygen.",
].join("\n\n");

test("page refs: an answer is traced to its page, by the page's own number", () => {
  const find = pageFinder(PAGES, ["bio.pdf"]);
  assert.equal(find("They release energy from glucose in aerobic respiration.", "What do mitochondria do?"), "PDF page 5");
  assert.equal(find("A phospholipid bilayer with proteins", "What is the cell membrane made of?"), "PDF page 4");
});

test("page refs: nothing is named when the notes don't hold the answer", () => {
  const find = pageFinder(PAGES, ["bio.pdf"]);
  assert.equal(find("The Treaty of Versailles was signed in 1919", "Which treaty ended the war?"), undefined);
  // The question's words are on page 5, but the answer isn't.
  assert.equal(find("Peter Mitchell, awarded a Nobel Prize", "Who explained how mitochondria release energy?"), undefined);
  assert.equal(find("Glucose", ""), undefined, "one word is too little to go on");
});

test("page refs: a page of review questions is never named", () => {
  const text = `${PAGES}\n\n[Page 7]\nWhat do mitochondria release from glucose in aerobic respiration? How many ATP? What do chloroplasts absorb in sunlight?`;
  const find = pageFinder(text, ["bio.pdf"]);
  assert.equal(find("Energy from glucose in aerobic respiration", "What do mitochondria release?"), "PDF page 5");
});

test("page refs: pasted notes and Word documents have no pages to name", () => {
  const find = pageFinder("Mitochondria release energy from glucose in aerobic respiration.", ["Pasted notes"]);
  assert.equal(find("Energy from glucose in aerobic respiration", "What do mitochondria release?"), undefined);
});

test("page refs: with several files, the file is named and a Word document doesn't borrow a page", () => {
  const names = ["bio.pdf (pp. 4–6)", "essay.docx", "war.pptx (slides 2–3)"];
  const text = [
    `=== ${names[0]} ===\n${PAGES}`,
    `=== ${names[1]} ===\nOsmosis is the movement of water across a partially permeable membrane.`,
    `=== ${names[2]} ===\n[Slide 2]\nThe assassination of Archduke Franz Ferdinand in Sarajevo triggered the war in 1914.`,
  ].join("\n\n");
  const find = pageFinder(text, names);
  assert.equal(find("Release energy from glucose in aerobic respiration", "What do mitochondria do?"), "PDF page 5 of bio.pdf");
  assert.equal(find("The assassination of Archduke Franz Ferdinand", "What triggered the war in 1914?"), "slide 2 of war.pptx");
  assert.equal(find("Movement of water across a partially permeable membrane", "What is osmosis?"), undefined);
});

test("page refs: spelling differences the AI makes don't hide a match", () => {
  assert.deepEqual(wordsOf("CO₂ and H₂O"), wordsOf("CO2 and H2O"));
  assert.deepEqual(wordsOf("1,000 cells"), wordsOf("1000 cell"));
  assert.deepEqual(wordsOf("photo-\nsynthesis"), wordsOf("photosynthesis"));
  assert.deepEqual(wordsOf("الْمُنَاخُ"), wordsOf("المناخ"));
  assert.deepEqual(wordsOf("المناخیة وأھمھا"), wordsOf("المناخية وأهمها"));
  assert.deepEqual(wordsOf("األكبر"), wordsOf("الأكبر"));
  assert.ok(wordsOf("光合作用").length > 1);
});

const question = (extra = {}) => ({
  id: "q1",
  question: "What do mitochondria release from glucose?",
  options: ["Oxygen", "Energy, in aerobic respiration"],
  correctIndex: 1,
  explanation: "Aerobic respiration releases energy from glucose.",
  topic: "",
  ...extra,
});
const kit = () => ({
  title: "Cells",
  summary: { tldr: "", sections: [], confusedTerms: [], memoryTricks: [], keyTerms: [] },
  flashcards: [{ id: "f1", front: "What do chloroplasts absorb?", back: "Sunlight, for photosynthesis." }],
  quiz: [question(), question({ id: "q2", question: "Who won?", options: ["Napoleon at Austerlitz", "Nobody"], correctIndex: 0, explanation: "" })],
  learningPoints: [{ id: "LP-1", number: 1, title: "T", objective: "O", keyExplanation: "K", example: "", miniQuiz: [question()] }],
});

test("page refs: cards, exam questions and mini-quizzes get them, and they survive saving", () => {
  const out = addPageRefs(kit(), PAGES, ["bio.pdf"]);
  assert.equal(out.flashcards[0].page, "PDF page 6");
  assert.equal(out.quiz[0].page, "PDF page 5");
  assert.ok(!("page" in out.quiz[1]));
  assert.equal(out.learningPoints[0].miniQuiz[0].page, "PDF page 5");
  const saved = upgradeStoredKit(storedKitSchema.parse(JSON.parse(JSON.stringify(out))));
  assert.equal(saved.flashcards[0].page, "PDF page 6");
  assert.equal(saved.quiz[0].page, "PDF page 5");
  assert.equal(saved.learningPoints[0].miniQuiz[0].page, "PDF page 5");
});

test("page refs: older kits still open, and a bad value is dropped rather than the kit", () => {
  assert.ok(storedKitSchema.safeParse(kit()).success);
  const odd = kit();
  odd.quiz[0].page = 12;
  const parsed = storedKitSchema.safeParse(odd);
  assert.ok(parsed.success);
  assert.equal(parsed.data.quiz[0].page, undefined);
});

test("page refs: shared kits don't carry the student's file names", () => {
  const plain = withoutPageRefs(addPageRefs(kit(), PAGES, ["bio.pdf"]));
  assert.deepEqual(plain, kit());
});
