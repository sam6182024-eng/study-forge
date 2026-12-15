// Prints the latest feedback messages and problem reports.
//   npm run feedback            -> latest 30
//   npm run feedback -- 100     -> latest 100
//   npm run feedback -- reports -> only reports (wrong or confusing cards and questions)
//   npm run feedback -- ratings -> only 1-5 ratings from the "How helpful was StudyForge?" popup
import { Redis } from "@upstash/redis";

const url = process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL;
const token = process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN;
if (!url || !token) {
  console.error("No Redis credentials. Run `vercel env pull .env.local` first.");
  process.exit(1);
}

const args = process.argv.slice(2);
const count = Number(args.find((a) => /^\d+$/.test(a)) ?? 30);
const only = args.includes("reports")
  ? "report"
  : args.includes("messages")
    ? "feedback"
    : args.includes("ratings")
      ? "rating"
      : null;

const redis = new Redis({ url, token });
const total = await redis.llen("studyforge:feedback");
const raw = await redis.lrange("studyforge:feedback", 0, only ? 1999 : count - 1);
const entries = raw.map((e) => (typeof e === "string" ? JSON.parse(e) : e)).filter((e) => !only || e.type === only).slice(0, count);

const REASONS = { wrong: "Wrong answer", confusing: "Confusing", "not-in-notes": "Not in my notes" };
const MOODS = { love: "Loving it", ok: "It's OK", frustrated: "Frustrated" };
const when = (iso) => new Date(iso).toLocaleString();

console.log(`${total} stored in total. Showing ${entries.length}, newest first.\n`);
for (const e of entries) {
  if (e.type === "feedback") {
    console.log(`[${when(e.at)}] FEEDBACK${e.mood ? ` (${MOODS[e.mood]})` : ""}`);
    console.log(`  ${e.message.replace(/\n/g, "\n  ")}\n`);
  } else if (e.type === "rating") {
    console.log(`[${when(e.at)}] RATING ${e.rating}/5 after ${e.activity === "exam" ? "a practice exam" : "flashcards"}`);
    console.log(e.comment ? `  ${e.comment.replace(/\n/g, "\n  ")}\n` : "");
  } else {
    console.log(`[${when(e.at)}] REPORT: ${REASONS[e.reason]} in "${e.kitTitle}"`);
    if (e.item.kind === "card") {
      console.log(`  Card front: ${e.item.front}\n  Card back:  ${e.item.back}\n`);
    } else {
      const opts = e.item.options.map((o, i) => `${i === e.item.correctIndex ? "*" : " "}${"ABCDEF"[i]}. ${o}`).join("\n    ");
      console.log(`  Question: ${e.item.question}\n    ${opts}\n  Explanation: ${e.item.explanation}\n`);
    }
  }
}
