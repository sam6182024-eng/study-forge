/**
 * Kit quality tests, step 3: sum up the judged kits.
 *
 *   npm run eval:report -- --out=eval-results/name
 *
 * Prints a table per model and writes <out>/report.md, with every quiz question where the judge
 * disagreed with the answer key and every flagged claim, for a person to check.
 */
import { readFileSync, readdirSync, writeFileSync } from "node:fs";

const out = process.argv.find((a) => a.startsWith("--out="))?.slice(6);
if (!out) throw new Error("Pass --out=<results folder>.");
const results = readdirSync(`${out}/judged`)
  .filter((f) => f.endsWith(".json"))
  .map((f) => JSON.parse(readFileSync(`${out}/judged/${f}`, "utf8")));

const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : NaN;
};
const avg = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);
const pct = (x) => (Number.isFinite(x) ? `${Math.round(x * 100)}%` : "–");
const f1 = (x) => (Number.isFinite(x) ? x.toFixed(1) : "–");

function summarise(list) {
  const made = list.filter((r) => r.ok);
  const judged = made.filter((r) => r.judge);
  const questions = judged.reduce((n, r) => n + r.quiz.answered, 0);
  const disagreed = judged.reduce((n, r) => n + r.quiz.disagreements.length, 0);
  const claims = judged.reduce((n, r) => n + r.checks.counts.flashcards + r.checks.counts.bullets + r.checks.counts.keyTerms, 0);
  const wrong = judged.reduce((n, r) => n + r.judge.claims.filter((c) => c.status === "wrong").length, 0);
  const unsupported = judged.reduce((n, r) => n + r.judge.claims.filter((c) => c.status === "not-in-source").length, 0);
  return {
    kits: `${made.length}/${list.length}`,
    medianSeconds: median(made.map((r) => r.seconds)),
    busyWaits: list.reduce((n, r) => n + (r.busyWaits ?? 0), 0),
    quizDisagree: questions ? disagreed / questions : NaN,
    wrongClaims: claims ? wrong / claims : NaN,
    unsupportedClaims: claims ? unsupported / claims : NaN,
    coverage: avg(judged.map((r) => r.judge.coverage)),
    questionQuality: avg(judged.map((r) => r.judge.questionQuality)),
    clarity: avg(judged.map((r) => r.judge.clarity)),
    longestIsAnswer: avg(made.map((r) => r.checks?.longestIsAnswer).filter(Number.isFinite)),
    quiz: avg(made.map((r) => r.checks?.counts.quiz).filter(Number.isFinite)),
    cards: avg(made.map((r) => r.checks?.counts.flashcards).filter(Number.isFinite)),
    noTopic: made.reduce((n, r) => n + (r.checks?.questionsWithoutTopic ?? 0), 0),
    dupCards: made.reduce((n, r) => n + (r.checks?.duplicateCards.length ?? 0), 0),
  };
}

const models = [...new Set(results.map((r) => r.model))];
const items = [...new Set(results.map((r) => r.item))].sort();
const rows = models.map((m) => ({ model: m, ...summarise(results.filter((r) => r.model === m)) }));

const header = "| Model | Kits made | Median time | Busy waits | Quiz answers disputed | Wrong claims | Claims not in notes | Coverage | Question quality | Clarity | Longest option is answer | Questions | Cards | Questions with no topic | Duplicate cards |";
const line = "|" + "---|".repeat(15);
const table = [
  header,
  line,
  ...rows.map((r) => `| ${r.model} | ${r.kits} | ${f1(r.medianSeconds)}s | ${r.busyWaits} | ${pct(r.quizDisagree)} | ${pct(r.wrongClaims)} | ${pct(r.unsupportedClaims)} | ${f1(r.coverage)} | ${f1(r.questionQuality)} | ${f1(r.clarity)} | ${pct(r.longestIsAnswer)} | ${f1(r.quiz)} | ${f1(r.cards)} | ${r.noTopic} | ${r.dupCards} |`),
].join("\n");

const grid = [
  `| File | ${models.join(" | ")} |`,
  "|" + "---|".repeat(models.length + 1),
  ...items.map((item) => {
    const cells = models.map((m) => {
      const r = results.find((x) => x.item === item && x.model === m);
      if (!r) return "";
      if (!r.ok) return `FAIL (${r.error?.split(":")[0]})`;
      if (!r.judge) return "made, not judged";
      return `${r.quiz.agreed}/${r.quiz.answered} · ${r.judge.claims.length} flags · ${r.judge.coverage}/${r.judge.questionQuality}/${r.judge.clarity}`;
    });
    return `| ${item} | ${cells.join(" | ")} |`;
  }),
].join("\n");

const failures = results.filter((r) => !r.ok).map((r) => `- ${r.model} · ${r.item}: ${r.error}`);
const disputes = results.flatMap((r) =>
  (r.quiz?.disagreements ?? []).map(
    (d) => `### ${r.model} · ${r.item} · ${d.id}\n${d.question}\n${d.options.map((o, i) => `- ${i === d.key ? "**key** " : ""}${i === d.judge ? "_judge_ " : ""}${i}. ${o}`).join("\n")}\n\nJudge: ${d.problem}${d.note ? `: ${d.note}` : ""}\nKit's explanation: ${d.explanation}\n`,
  ),
);
const flags = results.flatMap((r) => (r.judge?.claims ?? []).map((c) => `- ${r.model} · ${r.item} · ${c.id} (${c.status}): ${c.note}`));
const notes = results
  .filter((r) => r.judge)
  .map((r) => `- ${r.model} · ${r.item}: coverage ${r.judge.coverage} (${r.judge.coverageMissing || "–"}); questions ${r.judge.questionQuality} (${r.judge.questionNote || "–"}); clarity ${r.judge.clarity} (${r.judge.clarityNote || "–"})`);

writeFileSync(
  `${out}/report.md`,
  `# Kit quality: ${out}\n\nScores 1-5 from the judge. "Disputed" = the judge, answering without the key, picked a different answer or found a problem.\n\n${table}\n\n## By file\nquiz agreed · claims flagged · coverage/question quality/clarity\n\n${grid}\n\n## Failures\n${failures.join("\n") || "none"}\n\n## Disputed quiz answers\n${disputes.join("\n") || "none"}\n\n## Flagged claims\n${flags.join("\n") || "none"}\n\n## Judge notes\n${notes.join("\n")}\n`,
);
console.log(table);
console.log(`\n${disputes.length} disputed answers, ${flags.length} flagged claims, ${failures.length} failures -> ${out}/report.md`);
