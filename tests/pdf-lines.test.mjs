import test from "node:test";
import assert from "node:assert/strict";
import { joinItems } from "../lib/pdf-lines.ts";

const item = (str, x, dir = "rtl", hasEOL = false) => ({ str, dir, transform: [1, 0, 0, 1, x, 0], width: 5, hasEOL });

test("pdf lines: English is joined as it always was", () => {
  assert.equal(joinItems([item("Cells are", 0, "ltr"), item("small.", 50, "ltr", true), item("Next", 0, "ltr")]), "Cells are small.\nNext ");
});

test("pdf lines: an Arabic word split over two items is one word again", () => {
  assert.equal(joinItems([item("الوطن ا", 400), item("لعربي", 380, "rtl", true)]), "الوطن العربي\n");
});

test("pdf lines: Arabic saved letter by letter from left to right is put in reading order", () => {
  // As Chrome saves "في مناخ": the leftmost (last) letter first, in joined-up shapes.
  const items = [item("خ", 0), item("ﺎ", 5), item("ﻧ", 10), item("ﻣ", 15), item(" ", 20, "ltr"), item("ﻲ", 25), item("ﻓ", 30, "rtl", true)];
  assert.equal(joinItems(items), "في مناخ\n");
});

test("pdf lines: numbers inside a reversed line keep their own order", () => {
  const items = [item("م", 0), item(" ", 5, "ltr"), item("19", 10, "ltr"), item("45", 20, "ltr"), item(" ", 30, "ltr"), item("م", 35), item("ﺎ", 40), item("ﻋ", 45, "rtl", true)];
  assert.equal(joinItems(items), "عام 1945 م\n");
});

test("pdf lines: brackets in a reversed line open and close the right way", () => {
  // "(ماء)." with its leftmost mark first.
  const items = [item(".(", 0, "ltr"), item("ء", 10), item("ﺎ", 15), item("ﻣ", 20), item(")", 25, "ltr", true)];
  assert.equal(joinItems(items), "(ماء).\n");
});
