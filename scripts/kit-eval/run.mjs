/**
 * Kit quality tests, step 1: make a kit from every test file with every model.
 *
 *   npm run eval -- [--models=a,b] [--items=x,y] [--detail=standard|cram] [--limits=none] [--out=eval-results/name]
 *
 * --counts=off sends the old prompt, without exact counts for text kits.
 * --limits=none lifts production's time limits (up to 5 minutes), to judge slow models' content.
 *
 * Uses the app's own prompt, schema, clean-up and time limits (lib/ai), one model at a time, so
 * each result shows what that model gives students. A model that is busy (429/503) is retried
 * after a pause, and the pauses are counted; any other failure is recorded as it happened.
 * Kits and timings go to <out>/kits; run judge.mjs and report.mjs next.
 */
import { mkdirSync, readFileSync, readdirSync, writeFileSync, existsSync } from "node:fs";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { generateKitWith } from "../../lib/ai/generate.ts";
import { filesPrompt, instructionsFor, textPrompt } from "../../lib/ai/prompt.ts";

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, v = "true"] = a.replace(/^--/, "").split("=");
    return [k, v];
  }),
);
const key = process.env.GOOGLE_GENERATIVE_AI_API_KEY;
if (!key) throw new Error("GOOGLE_GENERATIVE_AI_API_KEY is missing (.env.local).");

const google = createGoogleGenerativeAI({ apiKey: key });
// Production reaches Gemma through OpenRouter. Here it runs on Google's native API (its
// OpenAI-compatible one cuts Gemma's answers off), with minimal thinking: the same model and
// prompt, so the content is comparable, but its speed isn't production's.
const gemma = (id) => ({ name: "openrouter", model: google(id), jsonMode: false, providerOptions: { google: { thinkingConfig: { thinkingLevel: "minimal" } } } });

/** Production's limits (lib/ai/generate.ts): text kits get 100s, first output within 25s (free) or 45s (Gemini). */
const NO_LIMITS = { timeoutMs: 300_000 };
const noLimits = process.argv.includes("--limits=none");
const GEMINI_LIMITS = noLimits ? NO_LIMITS : { timeoutMs: 100_000, firstOutputMs: 45_000 };
const FREE_LIMITS = noLimits ? NO_LIMITS : { timeoutMs: 100_000, firstOutputMs: 25_000 };

export const CANDIDATES = {
  "gemini-3.5-flash-lite": { files: true, provider: () => ({ name: "gemini", model: google("gemini-3.5-flash-lite"), jsonMode: false, ...GEMINI_LIMITS }) },
  "gemini-3.1-flash-lite": { files: true, provider: () => ({ name: "gemini", model: google("gemini-3.1-flash-lite"), jsonMode: false, ...GEMINI_LIMITS }) },
  "gemma-4-31b": { files: false, provider: () => ({ ...gemma("gemma-4-31b-it"), ...FREE_LIMITS }) },
  "gemma-4-26b": { files: false, provider: () => ({ ...gemma("gemma-4-26b-a4b-it"), ...FREE_LIMITS }) },
  "gemini-3.8-flash": { files: true, provider: () => ({ name: "gemini", model: google("gemini-3.8-flash"), jsonMode: false, ...GEMINI_LIMITS }) },
};

const corpusDir = new URL("./corpus/", import.meta.url);
const files = readdirSync(corpusDir);
const ITEMS = [
  ...files.filter((f) => f.endsWith(".txt") && !f.endsWith(".answer.txt")).map((f) => ({ id: f.replace(/\.txt$/, ""), kind: "text", file: f })),
  ...files.filter((f) => f.endsWith(".jpg")).map((f) => ({ id: f.replace(/\.jpg$/, ""), kind: "image", file: f })),
];

const models = (args.models ?? Object.keys(CANDIDATES).join(",")).split(",");
const items = args.items ? ITEMS.filter((i) => args.items.split(",").includes(i.id)) : ITEMS;
const detail = args.detail ?? "standard";
const out = args.out ?? `eval-results/${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-")}`;
mkdirSync(`${out}/kits`, { recursive: true });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function request(item) {
  if (item.kind === "text") {
    const text = readFileSync(new URL(item.file, corpusDir), "utf8");
    // --counts=off leaves out the exact counts, to compare with the old prompt.
    const counts = args.counts === "off" ? undefined : detail;
    return { instructions: instructionsFor(detail), messages: [{ role: "user", content: textPrompt(text, [item.file], "", counts) }], detailLevel: detail };
  }
  // Like the app's file kits (Gemini reads the file itself), with the photo sent inline.
  const data = readFileSync(new URL(item.file, corpusDir));
  return {
    instructions: instructionsFor(detail),
    messages: [{ role: "user", content: [{ type: "text", text: args.counts === "off" ? `Create a study kit from these 1 file(s): ${item.file}.` : filesPrompt([item.file], 1, detail) }, { type: "file", data, mediaType: "image/jpeg", filename: item.file }] }],
    detailLevel: detail,
  };
}

const busy = (e) => /429|503|RESOURCE_EXHAUSTED|UNAVAILABLE|high demand|quota|overloaded/i.test(`${e?.message} ${e?.statusCode ?? ""} ${e?.responseBody ?? ""}`);

async function runOne(item, model) {
  const path = `${out}/kits/${item.id}__${model}.json`;
  if (existsSync(path)) return JSON.parse(readFileSync(path, "utf8"));
  const record = { item: item.id, kind: item.kind, model, detail, limits: noLimits ? "none" : "production", busyWaits: 0, attempts: 0 };
  for (;;) {
    record.attempts++;
    const started = Date.now();
    try {
      const { kit } = await generateKitWith([CANDIDATES[model].provider()], request(item));
      Object.assign(record, { ok: true, seconds: (Date.now() - started) / 1000, kit });
      break;
    } catch (error) {
      if (busy(error) && record.busyWaits < 4) {
        record.busyWaits++;
        await wait(20_000 * record.busyWaits);
        continue;
      }
      Object.assign(record, { ok: false, seconds: (Date.now() - started) / 1000, error: `${error?.name}: ${String(error?.message).slice(0, 300)}` });
      break;
    }
  }
  writeFileSync(path, JSON.stringify(record, null, 1));
  return record;
}

const jobs = items.flatMap((item) => models.filter((m) => item.kind === "text" || CANDIDATES[m].files).map((model) => ({ item, model })));
console.log(`${jobs.length} kits (${items.length} files x ${models.length} models, ${detail}) -> ${out}`);
// One job per model at a time, so each model's rate limit is respected; models run side by side.
const byModel = Object.groupBy(jobs, (j) => j.model);
await Promise.all(
  Object.values(byModel).map(async (list) => {
    for (const { item, model } of list) {
      const r = await runOne(item, model);
      console.log(`${r.ok ? "ok  " : "FAIL"} ${model.padEnd(22)} ${item.id.padEnd(28)} ${String(r.seconds).padStart(6)}s${r.busyWaits ? ` (busy x${r.busyWaits})` : ""}${r.ok ? "" : `  ${r.error}`}`);
    }
  }),
);
writeFileSync(`${out}/run.json`, JSON.stringify({ detail, models, items: items.map((i) => i.id), finishedAt: new Date().toISOString() }, null, 1));
