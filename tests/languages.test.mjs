/**
 * Unit tests for kits in other languages and for material with nothing to study:
 * the PDF alphabet check (lib/pdf-text.ts), and the hidden "not study material" answer
 * (lib/kit-preview.ts, lib/ai/generate.ts).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { clean, pdfCanShow } from "../lib/pdf-text.ts";
import { previewFromPartial } from "../lib/kit-preview.ts";
import { NotStudyMaterialError } from "../lib/ai/generate.ts";
import { NOT_STUDY_MATERIAL } from "../lib/schema.ts";
import { SAMPLE_KIT } from "../lib/sample-kit.ts";

const withTitle = (title) => ({ ...SAMPLE_KIT, title });

test("the PDF download handles Latin kits, accents and science symbols", () => {
  assert.equal(pdfCanShow(SAMPLE_KIT), true);
  assert.equal(pdfCanShow(withTitle("Révision: énergie, CO₂ → H₂O, Δx ≥ 2 µm")), true);
  assert.equal(clean("“Quote” – dash"), '"Quote" - dash');
});

test("kits in other alphabets go to the print window instead of a PDF full of question marks", () => {
  assert.equal(pdfCanShow(withTitle("الدوائر الكهربائية")), false);
  assert.equal(pdfCanShow(withTitle("Электрические цепи")), false);
  assert.equal(pdfCanShow(withTitle("电路")), false);
  const deep = structuredClone(SAMPLE_KIT);
  deep.quiz[0].options[1] = "يقل";
  assert.equal(pdfCanShow(deep), false, "found anywhere in the kit, not just the title");
});

test("a question mark the notes really contain doesn't count as a missing letter", () => {
  assert.equal(pdfCanShow(withTitle("What is current?")), true);
});

test("the 'not study material' answer never shows in the preview, even half-written", () => {
  for (let n = 1; n <= NOT_STUDY_MATERIAL.length; n++) {
    const preview = previewFromPartial({ title: NOT_STUDY_MATERIAL.slice(0, n) }, "standard");
    assert.equal(preview.title, "", NOT_STUDY_MATERIAL.slice(0, n));
  }
  const declined = previewFromPartial(
    { title: NOT_STUDY_MATERIAL, summary: { tldr: "This photo is too blurry to read." } },
    "standard",
  );
  assert.equal(declined.summary.tldr, "", "the reason comes as an error, not as a summary");
  assert.equal(previewFromPartial({ title: "Nuclear physics" }, "standard").title, "Nuclear physics");
});

test("the student is told why, and that it didn't count", () => {
  const e = new NotStudyMaterialError("This photo is too blurry to read");
  assert.match(e.message, /^This doesn't look like notes/);
  assert.match(e.message, /too blurry to read\. Try a clearer photo/);
  assert.match(e.message, /didn't count towards your kits\.$/);
  assert.doesNotMatch(new NotStudyMaterialError("هذه الصورة غير واضحة؟").message, /؟\./);
  assert.doesNotMatch(new NotStudyMaterialError("").message, /\. \./);
});
