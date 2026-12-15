/**
 * Unit tests for how this browser keeps kits (lib/store.ts) and when signing in is suggested
 * (lib/sign-in-prompt.ts): kits are never deleted to make room, and a full browser is reported.
 */
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";

/** A localStorage that holds at most `limit` characters, like a real one with a quota. */
class FakeStorage {
  constructor() {
    this.map = new Map();
    this.limit = Infinity;
  }
  getItem(k) {
    return this.map.has(k) ? this.map.get(k) : null;
  }
  setItem(k, v) {
    const others = [...this.map].filter(([key]) => key !== k).reduce((n, [, val]) => n + val.length, 0);
    if (others + String(v).length > this.limit) throw new DOMException("full", "QuotaExceededError");
    this.map.set(k, String(v));
  }
  removeItem(k) {
    this.map.delete(k);
  }
}

const storage = new FakeStorage();
globalThis.localStorage = storage;
globalThis.window = { addEventListener() {}, removeEventListener() {} };
let persistCalls = 0;
Object.defineProperty(globalThis, "navigator", {
  value: { storage: { persist: async () => (persistCalls++, true) }, userAgent: "node", platform: "node", maxTouchPoints: 0 },
  configurable: true,
});

const store = await import("../lib/store.ts");
const prompt = await import("../lib/sign-in-prompt.ts");
const { SAMPLE_KIT, SAMPLE_SOURCE } = await import("../lib/sample-kit.ts");

beforeEach(() => {
  storage.map.clear();
  storage.limit = Infinity;
});

test("saving one of the student's own kits asks the browser to keep the data", () => {
  persistCalls = 0;
  store.saveKit(SAMPLE_KIT, [SAMPLE_SOURCE]);
  assert.equal(persistCalls, 0, "not for the sample kit");
  store.saveKit(SAMPLE_KIT, ["notes.txt"]);
  store.saveKit(SAMPLE_KIT, ["more.txt"]);
  assert.equal(persistCalls, 1, "once per visit");
});

test("a kit whose answers couldn't be checked keeps that note; a checked one has none", () => {
  const unchecked = store.saveKit(SAMPLE_KIT, ["notes.txt"], { unchecked: true });
  const checked = store.saveKit(SAMPLE_KIT, ["more.txt"]);
  const saved = store.readHistory();
  assert.equal(saved.find((k) => k.id === unchecked.id).unchecked, true);
  assert.equal("unchecked" in saved.find((k) => k.id === checked.id), false);
});

test("saving keeps every kit, past the old limit of 30", () => {
  for (let i = 0; i < 40; i++) store.saveKit(SAMPLE_KIT, [`notes-${i}.txt`]);
  assert.equal(store.readHistory().length, 40);
  assert.equal(store.readHistory().at(-1).sourceNames[0], "notes-0.txt", "the oldest kit is still there");
});

test("at the kit limit a new kit is refused and nothing is deleted", () => {
  const kits = Array.from({ length: store.MAX_HISTORY }, (_, i) => ({
    id: `k${i}`,
    createdAt: i,
    sourceNames: [`n${i}`],
    kit: SAMPLE_KIT,
    review: [],
  }));
  storage.setItem("studyforge:history", JSON.stringify(kits));
  assert.throws(() => store.saveKit(SAMPLE_KIT, ["one-more.txt"]), store.KitLimitError);
  assert.equal(store.readHistory().length, store.MAX_HISTORY);
});

test("when the browser is full, saving fails loudly and the saved kits are untouched", () => {
  store.saveKit(SAMPLE_KIT, ["first.txt"]);
  store.saveKit(SAMPLE_KIT, ["second.txt"]);
  const before = storage.getItem("studyforge:history");
  storage.limit = before.length + 10;
  let heard = 0;
  const stop = store.onStorageFull(() => heard++);
  assert.throws(() => store.saveKit(SAMPLE_KIT, ["third.txt"]), store.StorageFullError);
  stop();
  assert.equal(heard, 1, "the page is told so it can say so");
  assert.equal(storage.getItem("studyforge:history"), before, "the oldest kits weren't dropped to make room");
  assert.deepEqual(
    store.readHistory().map((k) => k.sourceNames[0]),
    ["second.txt", "first.txt"],
  );
});

test("progress that doesn't fit is reported, not half-saved", () => {
  const saved = store.saveKit(SAMPLE_KIT, ["notes.txt"]);
  const before = storage.getItem("studyforge:history");
  storage.limit = before.length;
  let heard = 0;
  const stop = store.onStorageFull(() => heard++);
  store.recordQuizResult(saved.id, { correct: 3, total: 5, missedIds: ["a", "b"], topics: {} });
  stop();
  assert.equal(heard, 1);
  assert.equal(storage.getItem("studyforge:history"), before);
});

test("a dismissed sign-in suggestion comes back once, two weeks later", () => {
  const day = 24 * 60 * 60 * 1000;
  assert.equal(prompt.promptDismissed(), false);
  prompt.dismissPrompt();
  assert.equal(prompt.promptDismissed(), true);
  assert.equal(prompt.promptDismissed(Date.now() + 13 * day), true);
  assert.equal(prompt.promptDismissed(Date.now() + 15 * day), false);
  prompt.dismissPrompt();
  assert.equal(prompt.promptDismissed(Date.now() + 365 * day), true, "two 'Not now's are final");
});

test("browsers that dismissed the old one-time suggestion aren't asked again", () => {
  storage.setItem("studyforge:sign-in-prompt", String(Date.now() - 100 * 24 * 60 * 60 * 1000));
  assert.equal(prompt.promptDismissed(), true);
});

test("finishing a test on the student's own kit suggests a backup; the sample kit doesn't", () => {
  const heard = [];
  const stop = prompt.onSignInPrompt((reason) => heard.push(reason));
  const sample = store.saveKit(SAMPLE_KIT, [SAMPLE_SOURCE]);
  prompt.noteStudied([sample.id]);
  assert.deepEqual(heard, []);
  const own = store.saveKit(SAMPLE_KIT, ["notes.txt"]);
  prompt.noteStudied([own.id]);
  stop();
  assert.deepEqual(heard, ["studied"]);
});

test("a shared kit opened again finds the copy already saved, even with a few questions removed", () => {
  const shared = { ...SAMPLE_KIT, title: "Electric circuits" };
  assert.equal(store.savedCopyOf(store.readHistory(), shared), undefined);
  const copy = store.saveKit(shared, ["Shared kit"]);
  store.saveKit({ ...SAMPLE_KIT, title: "Something else" }, ["notes.pdf"]);
  assert.equal(store.savedCopyOf(store.readHistory(), shared)?.id, copy.id);
  store.removeQuestion(copy.id, shared.quiz[0].id);
  assert.equal(store.savedCopyOf(store.readHistory(), shared)?.id, copy.id);
});

test("a different kit with the same title is not taken for a saved copy", () => {
  store.saveKit({ ...SAMPLE_KIT, title: "Photosynthesis" }, ["Shared kit"]);
  const other = {
    ...SAMPLE_KIT,
    title: "Photosynthesis",
    quiz: SAMPLE_KIT.quiz.map((q, i) => ({ ...q, question: `Another teacher's question ${i}?` })),
  };
  assert.equal(store.savedCopyOf(store.readHistory(), other), undefined);
});
