/**
 * Kit quality tests: numbers and names in a kit that never appear in its source notes.
 *
 *   node scripts/kit-eval/novel.mjs <results folder> [more folders...] [--list]
 *
 * The prompt's strict rule is "only facts from the material", and invented figures, dates and
 * names are the riskiest thing a kit can teach. Anything listed here is a lead to read, not
 * proof: a kit may fairly spell out "4" as "four" or write H₂O for H2O, which this undoes first.
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";

const folders = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const list = process.argv.includes("--list");
const corpus = new URL("./corpus/", import.meta.url);

const SUB = "₀₁₂₃₄₅₆₇₈₉", SUP = "⁰¹²³⁴⁵⁶⁷⁸⁹";
/** Lowercase, with sub/superscript digits made plain, so "CO₂" matches "CO2". */
function plain(s) {
  return s
    .toLowerCase()
    .replace(/[₀-₉]/g, (c) => String(SUB.indexOf(c)))
    .replace(/[⁰-⁹]/g, (c) => String(SUP.indexOf(c)))
    .replace(/\*\*/g, "")
    .replace(/[‐-―]/g, "-");
}
const NUMBER_WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
/** Common words that start sentences or headings: not names. */
const COMMON = new Set(
  "the a an this that these those it its in on of for and or but if when what which who why how where is are was were be by with from to as at not no yes all each every both either neither true false because so then than also however therefore thus first second third final key main example examples note step steps type types part parts stage stages unlike like during after before while use using used make makes made can could would should will may might must one two three four five six seven eight nine ten i ii iii iv v vi vii viii ix x".split(
    " ",
  ),
);

function sourceOf(item) {
  for (const name of [`${item}.txt`, `${item}.answer.txt`]) {
    const url = new URL(name, corpus);
    if (existsSync(url)) return readFileSync(url, "utf8");
  }
  return "";
}

/**
 * What a kit teaches: everything except the wrong options of its questions (invented names
 * there are just believable distractors). Headings are left out too, as they are only labels.
 */
function kitText(kit) {
  const right = (q) => [q.question, q.options[q.correctIndex], q.explanation];
  const s = kit.summary;
  return [
    s.tldr,
    ...s.sections.flatMap((x) => [...x.bullets, x.processFlow]),
    ...s.confusedTerms.flatMap((c) => [c.termA, c.termB, c.difference]),
    ...s.memoryTricks,
    ...s.keyTerms.flatMap((t) => [t.term, t.definition]),
    ...kit.flashcards.flatMap((c) => [c.front, c.back]),
    ...kit.quiz.flatMap(right),
    ...kit.learningPoints.flatMap((lp) => [lp.objective, lp.keyExplanation, lp.example, ...lp.miniQuiz.flatMap(right)]),
  ].join("\n");
}

export function novel(kit, source) {
  const src = plain(source);
  const srcNumbers = new Set(src.match(/\d+(?:[.,]\d+)?/g) ?? []);
  for (const [i, w] of NUMBER_WORDS.entries()) if (new RegExp(`\\b${w}\\b`).test(src)) srcNumbers.add(String(i));
  const text = kitText(kit);
  const numbers = new Set();
  for (const n of plain(text).match(/\d+(?:[.,]\d+)?/g) ?? []) {
    // Small whole numbers are mostly counting ("3 stages", "Step 2"); flag bigger or decimal ones.
    if (!srcNumbers.has(n) && !(Number(n) <= 12 && /^\d+$/.test(n))) numbers.add(n);
  }
  const names = new Set();
  // Capitalised words not at the start of a sentence or line, and not in the source anywhere.
  for (const m of text.matchAll(/(?<=[a-z,;:)] )([A-Z][a-z]{2,}(?:[ -][A-Z][a-z]+)*)/g)) {
    const name = m[1];
    if (name.split(/[ -]/).every((w) => COMMON.has(w.toLowerCase()))) continue;
    if (!src.includes(plain(name)) && !name.split(/[ -]/).every((w) => src.includes(plain(w)))) names.add(name);
  }
  return { numbers: [...numbers], names: [...names] };
}

for (const folder of folders) {
  console.log(`\n${folder}`);
  const rows = readdirSync(`${folder}/kits`)
    .map((f) => JSON.parse(readFileSync(`${folder}/kits/${f}`, "utf8")))
    .filter((r) => r.ok)
    .sort((a, b) => a.model.localeCompare(b.model) || a.item.localeCompare(b.item));
  const totals = {};
  for (const r of rows) {
    const found = novel(r.kit, sourceOf(r.item));
    const t = (totals[r.model] ??= { kits: 0, numbers: 0, names: 0 });
    t.kits++;
    t.numbers += found.numbers.length;
    t.names += found.names.length;
    if (list && (found.numbers.length || found.names.length)) {
      console.log(`  ${r.model} · ${r.item}: numbers [${found.numbers.join(", ")}] names [${found.names.join(", ")}]`);
    }
  }
  for (const [model, t] of Object.entries(totals)) {
    console.log(`  ${model.padEnd(22)} ${t.kits} kits · ${(t.numbers / t.kits).toFixed(1)} new numbers and ${(t.names / t.kits).toFixed(1)} new names per kit`);
  }
}
