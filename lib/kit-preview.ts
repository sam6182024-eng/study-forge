/**
 * What the browser shows while a kit is still being written: the title and
 * summary so far, and how many practice items are done. Built on the server
 * from the model's partial JSON, so the browser only ever gets clean data.
 */
import { NOT_STUDY_MATERIAL, type DetailLevel, type Summary } from "./schema";

export type KitPreview = {
  title: string;
  summary: Summary;
  /** "summary" while the summary is being written, then "practice", then "checking" while the answers are double-checked. */
  phase: "summary" | "practice" | "checking";
  counts: { flashcards: number; quiz: number; learningPoints: number };
};

/** Events in the streamed generate response, one JSON object per line. */
export type KitStreamEvent =
  | { type: "preview"; preview: KitPreview }
  /** The provider failed partway: the preview so far is discarded. */
  | { type: "reset" }
  | { type: "kit"; kit: unknown; cached: boolean; unchecked?: boolean }
  | { type: "error"; status: number; error: string; code?: string; retryAfterSeconds?: number | null };

export const KIT_STREAM_TYPE = "application/x-ndjson";

type Loose = Record<string, unknown>;

const isObject = (v: unknown): v is Loose => typeof v === "object" && v !== null && !Array.isArray(v);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const objects = (v: unknown): Loose[] => list(v).filter(isObject);

/** A string still being written, minus a dangling "**" so bold doesn't flicker as asterisks. */
function text(v: unknown): string {
  if (typeof v !== "string") return "";
  const marks = v.split("**").length - 1;
  return marks % 2 === 1 ? v.slice(0, v.lastIndexOf("**")) + v.slice(v.lastIndexOf("**") + 2) : v;
}

const strings = (v: unknown) => list(v).map(text).filter((s) => s.trim().length > 0);

/**
 * The items of a practice list that are finished. While the list is the last thing in the answer
 * so far, its last item may still be half-written (and can briefly stop looking valid), so it
 * isn't counted yet: otherwise the count jumps 15, 14, 15.
 */
function finished(kit: Loose, key: string, valid: (item: Loose) => unknown) {
  const items = objects(kit[key]);
  const writing = Object.keys(kit).at(-1) === key;
  return (writing ? items.slice(0, -1) : items).filter(valid);
}

export function previewFromPartial(partial: unknown, detailLevel: DetailLevel): KitPreview {
  const kit = isObject(partial) ? partial : {};
  const summary = isObject(kit.summary) ? kit.summary : {};
  const flashcards = finished(kit, "flashcards", (c) => text(c.front) && text(c.back));
  const quiz = finished(kit, "quiz", (q) => text(q.question) && list(q.options).length >= 2);
  const learningPoints = finished(kit, "learningPoints", (lp) => text(lp.title));

  // The sentinel for "not study material" (see lib/ai/prompt.ts) is never shown, even half-written,
  // and neither is the summary under it: the student sees the reason as an error instead.
  const title = text(kit.title);
  const declined = title.trim() === NOT_STUDY_MATERIAL;
  return {
    title: title && NOT_STUDY_MATERIAL.startsWith(title.trim()) ? "" : title,
    phase: "flashcards" in kit || "quiz" in kit || "learningPoints" in kit ? "practice" : "summary",
    counts: {
      flashcards: flashcards.length,
      quiz: quiz.length,
      learningPoints: learningPoints.length,
    },
    summary: {
      detailLevel,
      tldr: declined ? "" : text(summary.tldr),
      sections: objects(summary.sections)
        .map((s) => ({ heading: text(s.heading), bullets: strings(s.bullets), processFlow: text(s.processFlow) }))
        .filter((s) => s.heading.trim()),
      confusedTerms: objects(summary.confusedTerms)
        .map((c) => ({ termA: text(c.termA), termB: text(c.termB), difference: text(c.difference) }))
        .filter((c) => c.termA && c.termB && c.difference),
      memoryTricks: strings(summary.memoryTricks),
      keyTerms: objects(summary.keyTerms)
        .map((t) => ({ term: text(t.term), definition: text(t.definition) }))
        .filter((t) => t.term && t.definition),
    },
  };
}
