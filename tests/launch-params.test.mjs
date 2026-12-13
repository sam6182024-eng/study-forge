/** Unit tests for lib/launch-params.ts: the URL parameters that open the app in a given state. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { LAUNCH_PARAMS, readLaunchParams } from "../lib/launch-params.ts";

const read = (query, max = 15_000) => readLaunchParams(new URLSearchParams(query), max);

test("no launch parameters means a normal start", () => {
  assert.equal(read(""), null);
  assert.equal(read("utm_source=x"), null);
  assert.equal(read("text=%20%20"), null);
});

test("?open=<id> opens a saved kit, ahead of anything else", () => {
  assert.deepEqual(read("open=abc123"), { kind: "open", id: "abc123" });
  assert.deepEqual(read("open=abc123&sample"), { kind: "open", id: "abc123" });
});

test("?review=<id> opens a saved kit on its flashcards (from a reminder)", () => {
  assert.deepEqual(read("review=abc123"), { kind: "review", id: "abc123" });
  assert.deepEqual(read("review=abc123&sample"), { kind: "review", id: "abc123" });
});

test("?sample opens the sample kit, with or without a value", () => {
  assert.deepEqual(read("sample"), { kind: "sample" });
  assert.deepEqual(read("sample=1"), { kind: "sample" });
});

test("shared text lands in the paste box", () => {
  assert.deepEqual(read("text=Mitosis%20has%20four%20phases"), { kind: "shared", text: "Mitosis has four phases" });
});

test("shared title, text and link are joined, each kept once", () => {
  assert.deepEqual(read("title=Biology%20notes&text=Cells%20are%20small&url=https%3A%2F%2Fex.com"), {
    kind: "shared",
    text: "Biology notes\n\nCells are small\n\nhttps://ex.com",
  });
  // Many apps put the link inside the text as well.
  assert.deepEqual(read("text=Read%20https%3A%2F%2Fex.com&url=https%3A%2F%2Fex.com"), {
    kind: "shared",
    text: "Read https://ex.com",
  });
  // ...or the title.
  assert.deepEqual(read("title=Cells&text=Cells%20are%20small"), { kind: "shared", text: "Cells are small" });
});

test("a shared link alone still lands in the paste box", () => {
  assert.deepEqual(read("url=https%3A%2F%2Fex.com"), { kind: "shared", text: "https://ex.com" });
});

test("shared text is cut to the paste box limit", () => {
  const out = read(`text=${"a".repeat(50)}`, 10);
  assert.deepEqual(out, { kind: "shared", text: "a".repeat(10) });
});

test("LAUNCH_PARAMS names every parameter the reader uses", () => {
  assert.deepEqual([...LAUNCH_PARAMS].sort(), ["open", "review", "sample", "text", "title", "url"]);
});
