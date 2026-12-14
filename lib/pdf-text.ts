/** Text for the PDF study guide (lib/pdf.ts), whose built-in fonts only cover Latin-1. */
import { mathToPlainText } from "./math";
import type { StudyKit } from "./schema";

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

export function clean(text: string) {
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

/** Letters the PDF can't show at all (they would print as "?"): Arabic, Cyrillic, Chinese and so on. */
function unsupported(text: string) {
  return clean(text).split("?").length > text.split("?").length;
}

/**
 * Whether the downloadable PDF can show this kit. Kits in other alphabets go to the browser's own
 * print window instead, which renders every language (see ExportButtons).
 */
export function pdfCanShow(kit: StudyKit) {
  const texts: string[] = [];
  const collect = (value: unknown) => {
    if (typeof value === "string") texts.push(value);
    else if (Array.isArray(value)) value.forEach(collect);
    else if (value && typeof value === "object") Object.values(value).forEach(collect);
  };
  collect(kit);
  return !texts.some(unsupported);
}
