/**
 * Kit quality tests, step 2: score every kit that run.mjs made.
 *
 *   npm run eval:judge -- --out=eval-results/name [--judge=gemini-3.8-flash] [--parallel=3]
 *
 * Two kinds of score per kit, saved to <out>/judged:
 * - checks: counted from the kit itself (no AI), such as how often the right answer is the
 *   longest option, or questions whose topic matches no summary section.
 * - judge: a stronger model reads the source and (1) answers every quiz question without the
 *   answer key, (2) checks every flashcard and summary bullet against the source, and
 *   (3) rates coverage, question quality and clarity from 1 to 5.
 * A judged disagreement is a lead, not a verdict: report.mjs lists them for a person to check.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { generateText, Output } from "ai";
import { z } from "zod";

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, v = "true"] = a.replace(/^--/, "").split("=");
    return [k, v];
  }),
);
const out = args.out;
if (!out || !existsSync(`${out}/kits`)) throw new Error("Pass --out=<a folder run.mjs wrote>.");
const judgeModels = (args.judge ?? "gemini-3.8-flash,gemini-3.7-flash").split(",");
const parallel = Number(args.parallel ?? 3);
const google = createGoogleGenerativeAI({ apiKey: process.env.GOOGLE_GENERATIVE_AI_API_KEY });
const corpus = new URL("./corpus/", import.meta.url);
mkdirSync(`${out}/judged`, { recursive: true });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** What the student's notes say: the text file, or for a photo its answer key. */
function sourceText(item) {
  for (const name of [`${item}.txt`, `${item}.answer.txt`]) {
    const url = new URL(name, corpus);
    if (existsSync(url)) return readFileSync(url, "utf8");
  }
  throw new Error(`No source for ${item}`);
}

// ---------- checks (no AI) ----------

const norm = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const words = (s) => new Set(norm(s).split(" ").filter((w) => w.length > 2));
function overlap(a, b) {
  const A = words(a), B = words(b);
  if (!A.size || !B.size) return 0;
  let n = 0;
  for (const w of A) if (B.has(w)) n++;
  return n / Math.min(A.size, B.size);
}

export function checks(kit) {
  const quiz = kit.quiz;
  const positions = [0, 0, 0, 0, 0, 0];
  let longest = 0, uniqueLongest = 0, allAbove = 0, dupOptions = 0, noTopic = 0, notFour = 0;
  for (const q of quiz) {
    positions[q.correctIndex]++;
    const lengths = q.options.map((o) => o.length);
    const max = Math.max(...lengths);
    if (lengths.filter((l) => l === max).length === 1) {
      uniqueLongest++;
      if (lengths[q.correctIndex] === max) longest++;
    }
    if (q.options.some((o) => /\b(all|none|both) of the (above|these)\b/i.test(o))) allAbove++;
    if (new Set(q.options.map(norm)).size < q.options.length) dupOptions++;
    if (!q.topic) noTopic++;
    if (q.options.length !== 4) notFour++;
  }
  const cards = kit.flashcards;
  const dupCards = [];
  for (let i = 0; i < cards.length; i++)
    for (let j = i + 1; j < cards.length; j++)
      if (overlap(cards[i].front, cards[j].front) >= 0.8 && overlap(cards[i].back, cards[j].back) >= 0.6) dupCards.push([cards[i].id, cards[j].id]);
  // A card whose answer is mostly in its question gives itself away.
  const giveaways = cards.filter((c) => norm(c.back).length > 0 && norm(c.front).includes(norm(c.back))).map((c) => c.id);
  const mini = kit.learningPoints.flatMap((lp) => lp.miniQuiz);
  return {
    counts: {
      sections: kit.summary.sections.length,
      bullets: kit.summary.sections.reduce((n, s) => n + s.bullets.length, 0),
      keyTerms: kit.summary.keyTerms.length,
      flashcards: cards.length,
      quiz: quiz.length,
      learningPoints: kit.learningPoints.length,
      miniQuiz: mini.length,
    },
    answerPositions: positions.slice(0, 4),
    /** Share of questions (with one longest option) where the longest option is the answer: 25% is fair. */
    longestIsAnswer: uniqueLongest ? longest / uniqueLongest : 0,
    allOfTheAbove: allAbove,
    duplicateOptions: dupOptions,
    questionsWithoutTopic: noTopic,
    notFourOptions: notFour,
    duplicateCards: dupCards,
    giveawayCards: giveaways,
  };
}

// ---------- judge (AI) ----------

const verdict = z.object({
  answers: z
    .array(
      z.object({
        id: z.string(),
        chosen: z.number().int().describe("Zero-based index of the option the source supports, or -1 if none is right."),
        problem: z.enum(["none", "no-correct-option", "several-correct", "not-in-source", "unclear-question"]),
        note: z.string().describe("One short sentence; empty if no problem."),
      }),
    )
    .describe("One entry per quiz question, in order."),
  claims: z
    .array(
      z.object({
        id: z.string().describe("The claim's id, as given."),
        status: z.enum(["wrong", "not-in-source"]),
        note: z.string().describe("What is wrong or missing, in one sentence."),
      }),
    )
    .describe("ONLY the claims that are wrong or not supported by the source. Leave out claims that are fine."),
  coverage: z.number().int().min(1).max(5),
  coverageMissing: z.string().describe("The most important ideas of the source the kit leaves out, or empty."),
  questionQuality: z.number().int().min(1).max(5),
  questionNote: z.string(),
  clarity: z.number().int().min(1).max(5),
  clarityNote: z.string(),
});

const JUDGE_INSTRUCTIONS = `You are an exacting teacher checking a study kit that software made from a student's notes. Be strict and literal; students will learn from this kit.

You get the SOURCE (the student's notes) and parts of the KIT, each with an id.

1. QUIZ: answer each question yourself, using the source (and ordinary background knowledge only where the source is silent). The kit's answer key is hidden from you on purpose. Give the zero-based index of the right option. Flag "no-correct-option" or "several-correct" when that is so, "not-in-source" when the question tests something the source doesn't cover, and "unclear-question" when a careful student couldn't tell what is asked.

2. CLAIMS: check every flashcard (front and back together) and every summary bullet and key term. List ONLY the ones that are factually wrong ("wrong") or that state a specific fact the source doesn't support ("not-in-source"; a fair rewording, a simple definition, or a widely known textbook fact that fits the source is fine). Do not list claims that are correct.

3. RATE 1-5 (5 best):
- coverage: does the kit cover the source's important ideas, in proportion? 5 = nothing important missing.
- questionQuality: do the quiz questions test understanding rather than trivia, with plausible wrong options and no giveaways? 5 = like a good teacher's test.
- clarity: is everything easy for a student to read, without padding or confusing wording? 5 = very clear.
Name the main reason for any score below 5 in its note.`;

function judgePrompt(kit, source) {
  const quiz = kit.quiz.map((q) => `[${q.id}] ${q.question}\n${q.options.map((o, i) => `  ${i}. ${o}`).join("\n")}`).join("\n\n");
  const cards = kit.flashcards.map((c) => `[${c.id}] Q: ${c.front} | A: ${c.back}`).join("\n");
  const bullets = kit.summary.sections
    .flatMap((s, si) => s.bullets.map((b, bi) => `[s${si + 1}.${bi + 1}] (${s.heading}) ${b}`))
    .join("\n");
  const terms = kit.summary.keyTerms.map((t, i) => `[t${i + 1}] ${t.term}: ${t.definition}`).join("\n");
  return `SOURCE:\n"""\n${source}\n"""\n\nKIT TITLE: ${kit.title}\nKIT TL;DR: ${kit.summary.tldr}\nSECTIONS: ${kit.summary.sections.map((s) => s.heading).join(" | ")}\n\nQUIZ (answer each):\n${quiz}\n\nFLASHCARDS:\n${cards}\n\nSUMMARY BULLETS:\n${bullets}\n\nKEY TERMS:\n${terms}`;
}

const busy = (e) => /429|503|RESOURCE_EXHAUSTED|UNAVAILABLE|high demand|overloaded/i.test(`${e?.message} ${e?.statusCode ?? ""} ${e?.responseBody ?? ""}`);

async function judge(kit, source) {
  let lastError;
  for (const model of judgeModels) {
    for (let attempt = 1; attempt <= 4; attempt++) {
      try {
        const { output } = await generateText({
          model: google(model),
          instructions: JUDGE_INSTRUCTIONS,
          messages: [{ role: "user", content: judgePrompt(kit, source) }],
          output: Output.object({ schema: verdict, name: "Verdict" }),
          maxRetries: 0,
          abortSignal: AbortSignal.timeout(240_000),
        });
        return { judgeModel: model, ...output };
      } catch (error) {
        lastError = error;
        if (!busy(error)) break;
        await wait(15_000 * attempt);
      }
    }
  }
  throw lastError;
}

function compare(kit, verdict) {
  const byId = new Map(verdict.answers.map((a) => [a.id, a]));
  const disagreements = [];
  let agreed = 0;
  for (const q of kit.quiz) {
    const a = byId.get(q.id);
    if (!a) continue;
    if (a.chosen === q.correctIndex && a.problem === "none") agreed++;
    else disagreements.push({ id: q.id, question: q.question, options: q.options, key: q.correctIndex, judge: a.chosen, problem: a.problem, note: a.note, explanation: q.explanation });
  }
  return { answered: byId.size, agreed, disagreements };
}

// ---------- run ----------

const kitFiles = readdirSync(`${out}/kits`).filter((f) => f.endsWith(".json"));
const todo = kitFiles.filter((f) => !existsSync(`${out}/judged/${f}`));
console.log(`${kitFiles.length} kits, ${todo.length} to judge with ${judgeModels.join(" then ")}`);
let next = 0;
await Promise.all(
  Array.from({ length: parallel }, async () => {
    while (next < todo.length) {
      const file = todo[next++];
      const record = JSON.parse(readFileSync(`${out}/kits/${file}`, "utf8"));
      const result = { item: record.item, model: record.model, ok: record.ok, seconds: record.seconds, busyWaits: record.busyWaits, error: record.error };
      if (record.ok) {
        result.checks = checks(record.kit);
        try {
          const verdict = await judge(record.kit, sourceText(record.item));
          result.judge = verdict;
          result.quiz = compare(record.kit, verdict);
        } catch (error) {
          result.judgeError = `${error?.name}: ${String(error?.message).slice(0, 200)}`;
        }
      }
      writeFileSync(`${out}/judged/${file}`, JSON.stringify(result, null, 1));
      const q = result.quiz;
      console.log(`${file.padEnd(52)} ${record.ok ? (q ? `quiz ${q.agreed}/${q.answered} agree, ${result.judge.claims.length} claims flagged, cov ${result.judge.coverage} qq ${result.judge.questionQuality} cl ${result.judge.clarity}` : `JUDGE FAILED ${result.judgeError}`) : "no kit"}`);
    }
  }),
);
