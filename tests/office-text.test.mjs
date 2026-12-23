/** Word and PowerPoint text extraction (lib/office-text.ts), on small files zipped here. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { strToU8, zipSync } from "fflate";
import {
  hasEnoughText,
  isOldOffice,
  OfficeOpenError,
  officeKind,
  officeText,
  readOffice,
  xmlText,
} from "../lib/office-text.ts";

const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const rels = (...list) =>
  `<Relationships>${list.map(([id, type, target]) => `<Relationship Id="${id}" Type="${REL}/${type}" Target="${target}"/>`).join("")}</Relationships>`;
const zip = (files) => zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)])));
const slide = (text) => `<p:sld><a:p><a:r><a:t>${text}</a:t></a:r></a:p></p:sld>`;

test("file kinds go by name, whatever type the computer reports", () => {
  assert.equal(officeKind("Notes.DOCX"), "word");
  assert.equal(officeKind("Week 3.pptx"), "powerpoint");
  assert.equal(officeKind("notes.pdf"), null);
  assert.ok(isOldOffice("old.ppt") && isOldOffice("old.DOC"));
  assert.ok(!isOldOffice("new.docx"));
});

test("paragraphs, split runs, entities and tabs read as plain text", () => {
  const xml = `<w:p><w:pPr><w:tabs><w:tab w:val="left" w:pos="720"/></w:tabs></w:pPr><w:r><w:t>Acids &amp; </w:t></w:r><w:r><w:t xml:space="preserve">bases &#x2192; salts</w:t></w:r></w:p><w:p><w:r><w:t>pH</w:t><w:tab/><w:t>&lt; 7</w:t></w:r></w:p>`;
  assert.equal(xmlText(xml), "Acids & bases → salts\npH < 7");
});

test("raised text keeps its meaning: x² isn't x2", () => {
  const word = `<w:p><w:r><w:t>10</w:t></w:r><w:r><w:rPr><w:vertAlign w:val="superscript"/></w:rPr><w:t>3</w:t></w:r><w:r><w:t> m</w:t></w:r></w:p>`;
  assert.equal(xmlText(word), "10^3 m");
  const slides = `<a:p><a:r><a:rPr lang="en" baseline="30000"/><a:t>2</a:t></a:r><a:r><a:rPr baseline="-25000"/><a:t>2</a:t></a:r></a:p>`;
  assert.equal(xmlText(slides), "^22");
});

test("equations keep their fractions, powers and roots", () => {
  const xml = `<m:oMath><m:f><m:num><m:r><m:t>a</m:t></m:r></m:num><m:den><m:r><m:t>b</m:t></m:r></m:den></m:f><m:sSup><m:e><m:r><m:t>x</m:t></m:r></m:e><m:sup><m:r><m:t>2</m:t></m:r></m:sup></m:sSup><m:nary><m:naryPr><m:chr m:val="∑"/></m:naryPr><m:sub/><m:sup></m:sup></m:nary></m:oMath>`;
  assert.equal(xmlText(xml), "(a)/(b)x^(2)∑");
});

test("tables keep their rows, and a drawing saved in two formats is read once", () => {
  const cell = (t) => `<w:tc><w:p><w:r><w:t>${t}</w:t></w:r></w:p></w:tc>`;
  assert.equal(xmlText(`<w:tbl><w:tr>${cell("Stage")}${cell("ATP")}</w:tr><w:tr>${cell("Glycolysis")}${cell("2")}</w:tr></w:tbl>`), "Stage | ATP\nGlycolysis | 2");
  const box = "<w:p><w:r><w:t>Label</w:t></w:r></w:p>";
  assert.equal(xmlText(`<mc:AlternateContent><mc:Choice>${box}</mc:Choice><mc:Fallback>${box}</mc:Fallback></mc:AlternateContent>`), "Label");
});

test("a Word document is found through its own index, not a fixed name", async () => {
  const bytes = zip({ "_rels/.rels": rels(["r1", "officeDocument", "/word/document2.xml"]), "word/document2.xml": "<w:p><w:r><w:t>Hello</w:t></w:r></w:p>" });
  assert.deepEqual(await readOffice(bytes, "word"), { parts: ["Hello"] });
});

test("slides come in the order they're shown, with SmartArt and speaker notes", async () => {
  const bytes = zip({
    "_rels/.rels": rels(["r1", "officeDocument", "ppt/presentation.xml"]),
    "ppt/presentation.xml": `<p:sldIdLst><p:sldId id="256" r:id="rId3"/><p:sldId id="257" r:id="rId2"/></p:sldIdLst>`,
    "ppt/_rels/presentation.xml.rels": rels(["rId2", "slide", "slides/slide1.xml"], ["rId3", "slide", "slides/slide2.xml"]),
    "ppt/slides/slide1.xml": slide("Second") ,
    "ppt/slides/slide2.xml": slide("First"),
    "ppt/slides/_rels/slide1.xml.rels": rels(["a", "diagramData", "../diagrams/data1.xml"], ["b", "notesSlide", "../notesSlides/notesSlide1.xml"]),
    "ppt/diagrams/data1.xml": "<a:p><a:r><a:t>Step</a:t></a:r></a:p>",
    "ppt/notesSlides/notesSlide1.xml": `${slide("Say this")}<a:p><a:fld id="x" type="slidenum"><a:t>2</a:t></a:fld></a:p>`,
  });
  const { parts } = await readOffice(bytes, "powerpoint");
  assert.deepEqual(parts, ["First", "Second\nStep\nSpeaker notes: Say this"]);
  assert.equal(officeText(parts, "powerpoint", 2, 2), "[Slide 2]\nSecond\nStep\nSpeaker notes: Say this");
});

test("a locked, damaged or mislabelled file is refused", async () => {
  // Password-protected Office files are a different container, starting with these bytes.
  await assert.rejects(readOffice(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 1, 2, 3]), "word"), OfficeOpenError);
  await assert.rejects(readOffice(zip({ "hello.txt": "hi" }), "powerpoint"), OfficeOpenError);
});

test("a deck of pictures doesn't count as notes; a short handout does", () => {
  assert.ok(!hasEnoughText({ parts: Array(20).fill("Figure 12") }, "powerpoint"));
  assert.ok(!hasEnoughText({ parts: [""] }, "word"));
  assert.ok(hasEnoughText({ parts: ["x".repeat(100)] }, "word"));
});
