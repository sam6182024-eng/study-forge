/**
 * "Where does this come from?": finds the PDF page or slide each card and question was made from,
 * so a student can check an answer without searching the whole chapter.
 *
 * Plain word matching in the browser, with no AI: the page's own text is the evidence, so there's no
 * page number for a model to make up, and it costs nothing. A page is only named when a short stretch
 * of it holds most of what the answer says. Otherwise there's no reference: a wrong page is worse
 * than none. The two shares below were set by checking about 480 items from seven sample chapters
 * (English, Arabic and French): they name a page for about 4 in 5, and about 1 in 50 of those is off. Photos and scanned pages have no text to look in, so kits from those get none.
 */
import type { StudyKit } from "./schema";

type Page = { label: string; windows: Map<string, number>[] };

/** Words per stretch of a page looked at together, and how far apart the stretches start. */
const WINDOW = 90;
const STEP = 30;
/** Share of the item's words (rare ones count more) one stretch of the page must hold. */
export const MIN_ITEM_SHARE = 0.45;
/** The same for the answer by itself, so a page that only shares the question's words doesn't count. */
export const MIN_ANSWER_SHARE = 0.4;
/** Fewer telling words than this is too little to go on. */
const MIN_WORDS = 4;

/** Words that say nothing about the topic, in the languages students use most here. */
const COMMON = new Set(
  (
    "the a an and or but if of to in on at by for from with as is are was were be been being it its this that these those " +
    "which who what when where why how do does did can could will would should may might must have has had not no so than then " +
    "there their they them he she his her you your we our into about between because while during also such each other more most " +
    "some any all both one only same very correct answer option options question following best explains according used use " +
    "le la les un une des du de et ou en est sont dans par pour que qui sur au aux ce cette avec plus ne pas se son sa ses il elle " +
    "el los las una unos y o es son por para con del al se su sus lo como " +
    "في من على إلى عن مع هو هي أن إن ما لا كل هذا هذه ذلك التي الذي بين كان كانت أو ثم قد"
  ).split(" "),
);

/** One word in the form it's compared in: plurals and common endings off, Arabic "the" and vowel marks off. */
function root(word: string) {
  if (/^\p{Script=Arabic}+$/u.test(word)) {
    const plain = word.replace(/[أإآ]/g, "ا").replace(/[ىی]/g, "ي").replace(/[ھہ]/g, "ه").replace(/ک/g, "ك").replace(/ة$/, "ه")
      // Many PDFs give "الأ" back with its letters swapped.
      .replace(/^(.?)اال/, "$1الا");
    return plain.length > 4 ? plain.replace(/^(?:وال|بال|كال|فال|لل|ال)/, "") : plain;
  }
  if (word.length < 5 || /\d/.test(word)) return word;
  return word.replace(/(?:ations?|ingly|ings?|edly|ed|ies|es|s|ly|e|y)$/, (end) => (word.length - end.length >= 4 ? "" : end));
}

/** The telling words of some text, in order. "H₂O" and "H2O" come out the same. */
export function wordsOf(text: string): string[] {
  const plain = text
    .normalize("NFKD")
    .replace(/[\p{M}\u0640]/gu, "")
    .toLowerCase()
    // A word split over two lines, and 1,000 written as 1000.
    .replace(/(\p{L})-\s*\n\s*(\p{Ll})/gu, "$1$2")
    .replace(/(\d),(?=\d{3}\b)/g, "$1");
  const words: string[] = [];
  for (const [word] of plain.matchAll(/\d+(?:\.\d+)?\p{L}*|[\p{L}\p{N}]+/gu)) {
    if (/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]/u.test(word)) {
      // Written without spaces: compare pairs of characters.
      const chars = [...word];
      if (chars.length === 1) words.push(word);
      for (let i = 0; i + 1 < chars.length; i++) words.push(chars[i] + chars[i + 1]);
    } else if (!COMMON.has(word) && (word.length > 1 || /\p{N}/u.test(word))) {
      words.push(root(word));
    }
  }
  return words;
}

/** A page of review questions: it repeats the topic's words but answers nothing. */
function onlyQuestions(lines: string[]) {
  const said = lines.join(" ").match(/[^.!?؟。？]+[.!?؟。？]+/g) ?? [];
  return said.length >= 3 && said.filter((s) => /[?؟？]$/.test(s)).length > said.length / 2;
}

/** Splits the text sent to the AI back into its pages and slides, using the markers it was joined with. */
function pagesOf(text: string, sourceNames: string[]): Page[] {
  const pages: Page[] = [];
  let next = 0;
  let file = "";
  let current: { label: string; lines: string[] } | null = null;
  const close = () => {
    if (!current) return;
    const words = wordsOf(current.lines.join("\n"));
    const windows: Map<string, number>[] = [];
    for (let at = 0; at === 0 || at + WINDOW - STEP < words.length; at += STEP) {
      windows.push(new Map(words.slice(at, at + WINDOW).map((w) => [w, 1])));
    }
    if (words.length && !onlyQuestions(current.lines)) pages.push({ label: current.label, windows });
    current = null;
  };
  for (const line of text.split("\n")) {
    if (sourceNames.length > 1 && next < sourceNames.length && line === `=== ${sourceNames[next]} ===`) {
      close();
      // "Chapter 3.pdf (pp. 2–9)" → "Chapter 3.pdf"
      file = sourceNames[next++].replace(/ \((?:pp\.|slides) \d+–\d+\)$/, "");
      continue;
    }
    const marker = /^\[(Page|Slide) (\d+)\]$/.exec(line);
    if (marker) {
      close();
      const where = marker[1] === "Page" ? `PDF page ${marker[2]}` : `slide ${marker[2]}`;
      current = { label: file ? `${where} of ${file}` : where, lines: [] };
    } else {
      (current as { lines: string[] } | null)?.lines.push(line);
    }
  }
  close();
  return pages;
}

/** Finds the page an item comes from: its answer, and the rest of what it says. Undefined if unsure. */
export function pageFinder(text: string, sourceNames: string[]) {
  const pages = pagesOf(text, sourceNames);
  const seenOn = new Map<string, number>();
  for (const { windows } of pages) {
    for (const w of new Set(windows.flatMap((x) => [...x.keys()]))) seenOn.set(w, (seenOn.get(w) ?? 0) + 1);
  }
  // Words on every page say little about which page; words on none count as much as the rarest.
  const weight = (w: string) => Math.log(1 + pages.length / (seenOn.get(w) ?? 1));
  const share = (words: Set<string>, window: Map<string, number>) => {
    let held = 0;
    let all = 0;
    for (const w of words) {
      const value = weight(w);
      all += value;
      if (window.has(w)) held += value;
    }
    return all ? held / all : 0;
  };

  return (answer: string, rest: string): string | undefined => {
    const answerWords = new Set(wordsOf(answer));
    const allWords = new Set([...answerWords, ...wordsOf(rest)]);
    if (allWords.size < MIN_WORDS) return undefined;
    let best: { label: string; score: number } | undefined;
    for (const { label, windows } of pages) {
      for (const window of windows) {
        const item = share(allWords, window);
        const own = answerWords.size ? share(answerWords, window) : item;
        if (item < MIN_ITEM_SHARE || own < MIN_ANSWER_SHARE) continue;
        const score = item + own / 2;
        if (!best || score > best.score) best = { label, score };
      }
    }
    return best?.label;
  };
}

/** The kit without its page references: they name the student's own files, so they aren't shared. */
export function withoutPageRefs(kit: StudyKit): StudyKit {
  const strip = <T extends { page?: string }>(item: T): T => {
    const copy = { ...item };
    delete copy.page;
    return copy;
  };
  return {
    ...kit,
    flashcards: kit.flashcards.map(strip),
    quiz: kit.quiz.map(strip),
    learningPoints: kit.learningPoints.map((lp) => ({ ...lp, miniQuiz: lp.miniQuiz.map(strip) })),
  };
}

/**
 * The kit with `page` ("PDF page 12", "slide 4 of Cells.pptx") on every card and question it could be
 * found for. `text` and `sourceNames` are what the kit was made from.
 */
export function addPageRefs(kit: StudyKit, text: string, sourceNames: string[]): StudyKit {
  const find = pageFinder(text, sourceNames);
  const withPage = <T extends object>(item: T, page: string | undefined): T => (page ? { ...item, page } : item);
  const question = <Q extends StudyKit["quiz"][number] | StudyKit["learningPoints"][number]["miniQuiz"][number]>(q: Q) =>
    withPage(q, find(q.options[q.correctIndex] ?? "", `${q.question} ${q.explanation}`));
  return {
    ...kit,
    flashcards: kit.flashcards.map((c) => withPage(c, find(c.back, c.front))),
    quiz: kit.quiz.map(question),
    learningPoints: kit.learningPoints.map((lp) => ({ ...lp, miniQuiz: lp.miniQuiz.map(question) })),
  };
}
