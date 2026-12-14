import type { jsPDF } from "jspdf";
import { MASTERY_THRESHOLD, masteryStatus, pointPercent, type SavedKit } from "./store";
import { downloadBlob, fileNameFor } from "./export";
import { mathToPlainText } from "./math";
import { LOCALE } from "./locale";

/* ---------------- layout constants (mm, A4 portrait) ---------------- */

const PAGE_W = 210;
const PAGE_H = 297;
const MARGIN_X = 18;
const MARGIN_TOP = 20;
const MARGIN_BOTTOM = 20;
const CONTENT_W = PAGE_W - MARGIN_X * 2;
const PT_TO_MM = 0.3528;
const LINE_HEIGHT = 1.4;

type RGB = [number, number, number];
const INK: RGB = [47, 52, 59];
const MUTED: RGB = [111, 115, 122];
const ACCENT: RGB = [79, 125, 116];
const LINE: RGB = [220, 215, 204];
const GOOD: RGB = [78, 127, 90];
const WARN: RGB = [167, 123, 53];

const LETTERS = "ABCDEF";
const TAG = { size: 8, bold: true, color: ACCENT };

/**
 * jsPDF's built-in fonts only cover Latin-1. Swap common typographic
 * characters for ASCII and turn anything else unsupported into "?" so it
 * never renders as garbage.
 */
const REPLACEMENTS: Record<string, string> = {
  "‘": "'", "’": "'", "‚": ",", "‛": "'",
  "“": '"', "”": '"', "„": '"', "′": "'", "″": '"',
  "‐": "-", "‑": "-", "‒": "-", "–": "-", "—": " - ", "―": " - ", "−": "-",
  "…": "...", "•": "-", "·": "-", "→": "->", "←": "<-", "↔": "<->",
  "⇒": "=>", "⇔": "<=>", "≤": "<=", "≥": ">=", "≠": "!=", "≈": "~",
  "∞": "infinity", "√": "sqrt", "∑": "sum", "∏": "product", "∆": "delta",
  "Δ": "Delta", "α": "alpha", "β": "beta", "γ": "gamma", "δ": "delta",
  "ε": "epsilon", "θ": "theta", "λ": "lambda", "μ": "mu", "π": "pi",
  "σ": "sigma", "Σ": "Sigma", "φ": "phi", "ω": "omega", "Ω": "Omega",
  "⁰": "^0", "¹": "^1", "²": "^2", "³": "^3", "⁴": "^4", "⁵": "^5",
  "⁶": "^6", "⁷": "^7", "⁸": "^8", "⁹": "^9", "⁻": "^-",
  "₀": "0", "₁": "1", "₂": "2", "₃": "3", "₄": "4",
  "₅": "5", "₆": "6", "₇": "7", "₈": "8", "₉": "9",
  "⁺": "^+", "₊": "+", "₋": "-", "⇌": "<=>", "↑": "(up)", "↓": "(down)",
  "∓": "-/+", "≡": "===", "∝": "proportional to", "∂": "d", "∇": "nabla",
  "∫": "integral of ", "ζ": "zeta", "η": "eta", "ν": "nu", "ξ": "xi",
  "ρ": "rho", "τ": "tau", "χ": "chi", "ψ": "psi", "Γ": "Gamma", "Θ": "Theta",
  "Λ": "Lambda", "Π": "Pi", "Φ": "Phi", "Ψ": "Psi",
  " ": " ", "​": "", "﻿": "",
};

function clean(text: string) {
  let out = "";
  // The PDF can't render LaTeX, so math becomes readable plain text first.
  // **bold** markers are for the app; the PDF shows the plain words.
  const plain = mathToPlainText(text.replace(/\*\*(.+?)\*\*/g, "$1"));
  for (const ch of plain.replace(/\r\n?/g, "\n").replace(/\t/g, "  ")) {
    if (ch in REPLACEMENTS) {
      out += REPLACEMENTS[ch];
    } else if (ch === "\n" || (ch >= " " && ch <= "~") || (ch >= "¡" && ch <= "ÿ")) {
      out += ch;
    } else {
      // Try dropping accents (e.g. "ő" -> "o") before giving up.
      const base = ch.normalize("NFKD").replace(/[̀-ͯ]/g, "");
      out += /^[ -~¡-ÿ]+$/.test(base) ? base : "?";
    }
  }
  return out;
}

/* ---------------- a tiny flowing-text writer ---------------- */

type TextStyle = {
  size?: number;
  bold?: boolean;
  italic?: boolean;
  color?: RGB;
  /** Indent from the left margin, in mm. */
  indent?: number;
};

class Writer {
  y = MARGIN_TOP;
  readonly doc: jsPDF;
  constructor(doc: jsPDF) {
    this.doc = doc;
  }

  private apply({ size = 10.5, bold, italic, color = INK }: TextStyle) {
    const style = bold && italic ? "bolditalic" : bold ? "bold" : italic ? "italic" : "normal";
    this.doc.setFont("helvetica", style);
    this.doc.setFontSize(size);
    this.doc.setTextColor(...color);
  }

  lineHeight(size = 10.5) {
    return size * PT_TO_MM * LINE_HEIGHT;
  }

  /** Wraps text to the available width. Font settings must match what you'll draw. */
  lines(text: string, style: TextStyle = {}): string[] {
    this.apply(style);
    return this.doc.splitTextToSize(clean(text), CONTENT_W - (style.indent ?? 0)) as string[];
  }

  measure(text: string, style: TextStyle = {}) {
    return this.lines(text, style).length * this.lineHeight(style.size);
  }

  space(mm: number) {
    this.y += mm;
  }

  newPage() {
    this.doc.addPage();
    this.y = MARGIN_TOP;
  }

  /** Starts a new page unless `mm` of vertical space is left. */
  ensure(mm: number) {
    if (this.y + mm > PAGE_H - MARGIN_BOTTOM) this.newPage();
  }

  /** Keeps a block together on one page when it fits on a page at all. */
  keepTogether(mm: number) {
    if (mm <= PAGE_H - MARGIN_TOP - MARGIN_BOTTOM) this.ensure(mm);
  }

  text(text: string, style: TextStyle = {}) {
    const lines = this.lines(text, style);
    const lh = this.lineHeight(style.size);
    for (const line of lines) {
      this.ensure(lh);
      this.apply(style);
      this.doc.text(line, MARGIN_X + (style.indent ?? 0), this.y, { baseline: "top" });
      this.y += lh;
    }
  }

  /** A line with a hanging label, e.g. "A." or a bullet, and wrapped text beside it. */
  hanging(
    label: string | "bullet",
    text: string,
    style: TextStyle & { gutter?: number; labelStyle?: TextStyle } = {},
  ) {
    const indent = style.indent ?? 0;
    const gutter = style.gutter ?? 6;
    const lh = this.lineHeight(style.size);
    this.ensure(lh);
    if (label === "bullet") {
      this.doc.setFillColor(...ACCENT);
      this.doc.circle(MARGIN_X + indent + 1.4, this.y + lh / 2 - 0.2, 0.75, "F");
    } else {
      const labelStyle = style.labelStyle ?? { ...style, bold: true };
      this.apply(labelStyle);
      // Vertically centre a smaller label on the first line of text.
      const offset = ((style.size ?? 10.5) - (labelStyle.size ?? 10.5)) * PT_TO_MM / 2;
      this.doc.text(label, MARGIN_X + indent, this.y + offset, { baseline: "top" });
    }
    this.text(text, { ...style, indent: indent + gutter });
  }

  rule(color: RGB = LINE, width = 0.2) {
    this.doc.setDrawColor(...color);
    this.doc.setLineWidth(width);
    this.doc.line(MARGIN_X, this.y, PAGE_W - MARGIN_X, this.y);
  }

  sectionHeading(kicker: string, title: string) {
    this.ensure(30);
    this.text(kicker, { size: 9, bold: true, color: ACCENT });
    this.space(1);
    this.text(title, { size: 18, bold: true });
    this.space(2);
    this.rule(ACCENT, 0.5);
    this.space(6);
  }

  subHeading(title: string) {
    this.ensure(18); // never leave a heading stranded at the bottom of a page
    this.text(title.toUpperCase(), { size: 9.5, bold: true, color: MUTED });
    this.space(2.5);
  }
}

/* ---------------- the study guide ---------------- */

export async function exportStudyGuidePdf(saved: SavedKit) {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const { kit } = saved;
  const w = new Writer(doc);

  doc.setProperties({ title: clean(kit.title), subject: "Study guide", creator: "StudyForge" });

  // Header
  w.text("STUDYFORGE STUDY GUIDE", { size: 8.5, bold: true, color: ACCENT });
  w.space(2);
  w.text(kit.title, { size: 24, bold: true });
  w.space(2);
  const date = new Date(saved.createdAt).toLocaleDateString(LOCALE, {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
  w.text(`Generated ${date}`, { size: 10, color: MUTED });
  if (saved.sourceNames.length) {
    w.text(`Source: ${saved.sourceNames.join(", ")}`, { size: 9, color: MUTED });
  }
  const points = kit.learningPoints ?? [];
  const counts = [
    points.length ? `${points.length} learning points` : null,
    `${kit.flashcards.length} flashcards`,
    `${kit.quiz.length} practice questions`,
    `${kit.summary.keyTerms.length} key terms`,
  ].filter(Boolean);
  w.text(counts.join("  |  "), { size: 9, color: MUTED });
  if (points.length) {
    const mastered = points.filter(
      (lp) => masteryStatus(saved.mastery?.[lp.id]) === "mastered",
    ).length;
    w.text(`Mastery: ${mastered} of ${points.length} learning points mastered`, {
      size: 9,
      color: MUTED,
    });
  }
  w.space(4);
  w.rule();
  w.space(8);

  // Sections are numbered in order; the Learning Points section is skipped for older kits.
  let sectionNumber = 0;
  const section = (title: string) => w.sectionHeading(`Section ${++sectionNumber}`, title);

  section("Summary");
  const { summary } = kit;
  w.subHeading(summary.tldr ? "The Big Picture" : "Overview");
  const paragraphs = (summary.tldr || summary.overview || "")
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);
  paragraphs.forEach((para, i) => {
    w.text(para, { size: 11 });
    if (i < paragraphs.length - 1) w.space(3);
  });
  w.space(8);

  if (summary.sections.length) {
    w.subHeading("In Depth");
    for (const { heading, bullets, processFlow } of summary.sections) {
      // Keep each heading with at least the start of its text.
      w.keepTogether(w.measure(heading, { size: 11.5, bold: true }) + 30);
      w.text(heading, { size: 11.5, bold: true });
      w.space(1.5);
      for (const bullet of bullets) {
        w.hanging("bullet", bullet, { size: 10.5, gutter: 5 });
        w.space(1.2);
      }
      if (processFlow) {
        w.space(1);
        w.text(`Process: ${processFlow}`, { size: 10, italic: true, color: ACCENT });
      }
      w.space(5);
    }
    w.space(3);
  }

  if (summary.keyPoints?.length) {
    w.subHeading("Key Takeaways");
    for (const point of summary.keyPoints) {
      w.hanging("bullet", point, { size: 11, gutter: 5 });
      w.space(1.8);
    }
    w.space(6);
  }

  if (summary.confusedTerms.length) {
    w.subHeading("Don't Mix These Up");
    for (const { termA, termB, difference } of summary.confusedTerms) {
      const head = `${termA}  vs  ${termB}`;
      w.keepTogether(
        w.measure(head, { size: 11, bold: true }) + w.measure(difference, { size: 10.5, indent: 4 }) + 4,
      );
      w.text(head, { size: 11, bold: true });
      w.space(0.6);
      w.text(difference, { size: 10.5, indent: 4 });
      w.space(4);
    }
    w.space(2);
  }

  w.subHeading("Key Terms & Definitions");
  for (const { term, definition } of summary.keyTerms) {
    w.keepTogether(
      w.measure(term, { size: 11, bold: true }) +
        w.measure(definition, { size: 10.5, indent: 4 }) +
        4,
    );
    w.text(term, { size: 11, bold: true, color: ACCENT });
    w.space(0.6);
    w.text(definition, { size: 10.5, indent: 4 });
    w.space(4);
  }

  if (summary.memoryTricks.length) {
    w.space(2);
    w.subHeading("Memory Tricks");
    for (const trick of summary.memoryTricks) {
      w.hanging("bullet", trick, { size: 10.5, gutter: 5 });
      w.space(1.8);
    }
  }

  // Learning points, with self-check questions (answers are in the Answer Key)
  if (points.length) {
    w.newPage();
    section("Learning Points");
    w.text(
      `Work through each objective, then answer its questions. A point counts as mastered at ${MASTERY_THRESHOLD}% or higher in the app's Mastery tab.`,
      { size: 10, italic: true, color: MUTED },
    );
    w.space(6);

    points.forEach((lp, p) => {
      const score = saved.mastery?.[lp.id];
      const status = masteryStatus(score);
      const pct = pointPercent(score);
      const statusText =
        status === "unattempted"
          ? "Not yet practised"
          : `${status === "mastered" ? "Mastered" : "Needs review"} · last score ${score!.correct}/${score!.total} (${pct}%)`;

      // Keep the point's heading together with its objective.
      w.keepTogether(
        8 +
          w.measure(lp.title, { size: 14, bold: true }) +
          w.measure(lp.objective, { size: 10.5 }) +
          14,
      );
      w.text(`POINT ${lp.number}  |  ${statusText}`, {
        size: 8.5,
        bold: true,
        color: status === "mastered" ? GOOD : status === "review" ? WARN : MUTED,
      });
      w.space(1);
      w.text(lp.title, { size: 14, bold: true });
      w.space(3);

      w.text("OBJECTIVE", { size: 8, bold: true, color: ACCENT });
      w.space(1);
      w.text(lp.objective, { size: 10.5 });
      w.space(3.5);

      w.keepTogether(12);
      w.text("KEY EXPLANATION", { size: 8, bold: true, color: ACCENT });
      w.space(1);
      w.text(lp.keyExplanation.trim(), { size: 10.5 });
      w.space(4.5);

      if (lp.example) {
        w.keepTogether(12);
        w.text("WORKED EXAMPLE", { size: 8, bold: true, color: ACCENT });
        w.space(1);
        w.text(lp.example.trim(), { size: 10.5 });
        w.space(4.5);
      }

      w.keepTogether(16);
      w.text("CHECK YOURSELF", { size: 8, bold: true, color: ACCENT });
      w.space(2);
      lp.miniQuiz.forEach((q, i) => {
        const qH = w.measure(q.question, { size: 10.5, bold: true, indent: 10 });
        const optsH = q.options.reduce(
          (h, opt) => h + w.measure(opt, { size: 10, indent: 17 }) + 1,
          0,
        );
        w.keepTogether(qH + optsH + 6);
        w.hanging(`${lp.number}.${i + 1}`, q.question, { size: 10.5, bold: true, gutter: 10 });
        w.space(1.5);
        q.options.forEach((opt, j) => {
          w.hanging(`${LETTERS[j]}.`, opt, { size: 10, indent: 10, gutter: 7 });
          w.space(1);
        });
        w.space(3);
      });

      if (p < points.length - 1) {
        w.space(2);
        w.rule();
        w.space(7);
      }
    });
  }

  // Flashcards
  w.newPage();
  section("Flashcards");
  kit.flashcards.forEach((card, i) => {
    const frontH = w.measure(card.front, { size: 11, bold: true, indent: 16 });
    const backH = w.measure(card.back, { size: 10.5, indent: 16 });
    w.keepTogether(frontH + backH + 10);
    w.text(`CARD ${i + 1}`, { size: 8, bold: true, color: MUTED });
    w.space(1.2);
    w.hanging("FRONT", card.front, { size: 11, bold: true, gutter: 16, labelStyle: TAG });
    w.space(1.5);
    w.hanging("BACK", card.back, { size: 10.5, gutter: 16, labelStyle: TAG });
    w.space(4);
    if (i < kit.flashcards.length - 1) {
      w.rule();
      w.space(4);
    }
  });

  // Practice quiz
  w.newPage();
  section("Practice Quiz");
  w.text("Answer every question, then check the Answer Key at the end.", {
    size: 10,
    italic: true,
    color: MUTED,
  });
  w.space(6);
  kit.quiz.forEach((q, i) => {
    const num = `${i + 1}.`;
    const qH = w.measure(q.question, { size: 11, bold: true, indent: 8 });
    const optsH = q.options.reduce(
      (h, opt) => h + w.measure(opt, { size: 10.5, indent: 15 }) + 1.2,
      0,
    );
    w.keepTogether(qH + optsH + 8);
    w.hanging(num, q.question, { size: 11, bold: true, gutter: 8 });
    w.space(2);
    q.options.forEach((opt, j) => {
      w.hanging(`${LETTERS[j]}.`, opt, { size: 10.5, indent: 8, gutter: 7 });
      w.space(1.2);
    });
    w.space(5);
  });

  // Answer key
  w.newPage();
  w.sectionHeading("Answers", "Answer Key & Explanations");
  if (points.length) w.subHeading("Practice Quiz");
  kit.quiz.forEach((q, i) => {
    const answer = `${LETTERS[q.correctIndex]}. ${q.options[q.correctIndex]}`;
    w.keepTogether(
      w.measure(answer, { size: 11, bold: true, indent: 8 }) +
        w.measure(q.explanation, { size: 10.5, indent: 8 }) +
        8,
    );
    w.hanging(`${i + 1}.`, answer, { size: 11, bold: true, color: GOOD, gutter: 8 });
    w.space(1);
    w.text(q.explanation, { size: 10.5, indent: 8 });
    w.space(5);
  });

  if (points.length) {
    w.space(4);
    w.subHeading("Learning Point Questions");
    points.forEach((lp) => {
      w.keepTogether(14);
      w.text(`Point ${lp.number}: ${lp.title}`, { size: 10.5, bold: true, color: ACCENT });
      w.space(2);
      lp.miniQuiz.forEach((q, i) => {
        const answer = `${LETTERS[q.correctIndex]}. ${q.options[q.correctIndex]}`;
        w.keepTogether(
          w.measure(answer, { size: 10.5, bold: true, indent: 10 }) +
            w.measure(q.explanation, { size: 10, indent: 10 }) +
            6,
        );
        w.hanging(`${lp.number}.${i + 1}`, answer, {
          size: 10.5,
          bold: true,
          color: GOOD,
          gutter: 10,
        });
        w.space(0.8);
        w.text(q.explanation, { size: 10, indent: 10 });
        w.space(3.5);
      });
      w.space(2);
    });
  }

  // Footer on every page
  const pages = doc.getNumberOfPages();
  const footerTitle = doc.splitTextToSize(clean(kit.title), CONTENT_W - 40)[0] as string;
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(...MUTED);
    doc.setDrawColor(...LINE);
    doc.setLineWidth(0.2);
    doc.line(MARGIN_X, PAGE_H - 13, PAGE_W - MARGIN_X, PAGE_H - 13);
    doc.text(`StudyForge  |  ${footerTitle}`, MARGIN_X, PAGE_H - 9);
    doc.text(`Page ${p} of ${pages}`, PAGE_W - MARGIN_X, PAGE_H - 9, { align: "right" });
  }

  downloadBlob(doc.output("blob"), fileNameFor(kit.title, " - Study Guide.pdf"));
}
