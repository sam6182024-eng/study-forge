/**
 * Finds math in study text and converts it for places that can't render it.
 *
 * Math is written as $...$ (inline), $$...$$ (block), \(...\) or \[...\].
 * Inline $...$ follows Pandoc's rule so prices aren't mistaken for math: the
 * opening $ must be followed by a non-space, the closing $ preceded by a
 * non-space and not followed by a digit. So "$5 and $10" stays plain text.
 * \$ is a literal dollar sign.
 */

export type Segment =
  | { kind: "text"; text: string }
  | { kind: "math"; tex: string; display: boolean };

/** Cheap check before parsing: math needs a $ or a backslash. */
export function mayContainMath(text: string) {
  return text.includes("$") || text.includes("\\");
}

/** Index of the $ that closes inline math opened just before `start`, or -1. */
function inlineClose(s: string, start: number) {
  if (start >= s.length || /\s/.test(s[start])) return -1;
  for (let j = start; j < s.length; j++) {
    const ch = s[j];
    if (ch === "\\") {
      j++; // skip the escaped character, e.g. \$ inside math
    } else if (ch === "\n" && s[j + 1] === "\n") {
      return -1; // never across a paragraph break
    } else if (ch === "$") {
      if (j === start) return -1;
      if (/\s/.test(s[j - 1]) || /\d/.test(s[j + 1] ?? "")) continue;
      return j;
    }
  }
  return -1;
}

export function splitMath(input: string): Segment[] {
  const out: Segment[] = [];
  let text = "";
  const pushMath = (tex: string, display: boolean) => {
    if (text) out.push({ kind: "text", text });
    text = "";
    out.push({ kind: "math", tex: tex.trim(), display });
  };

  let i = 0;
  while (i < input.length) {
    const ch = input[i];
    if (ch === "\\") {
      const next = input[i + 1];
      if (next === "$") {
        text += "$";
        i += 2;
        continue;
      }
      if (next === "(" || next === "[") {
        const end = input.indexOf(next === "(" ? "\\)" : "\\]", i + 2);
        if (end > i + 2) {
          pushMath(input.slice(i + 2, end), next === "[");
          i = end + 2;
          continue;
        }
      }
    } else if (ch === "$") {
      if (input[i + 1] === "$") {
        const end = input.indexOf("$$", i + 2);
        if (end !== -1 && input.slice(i + 2, end).trim()) {
          pushMath(input.slice(i + 2, end), true);
          i = end + 2;
          continue;
        }
        text += "$$";
        i += 2;
        continue;
      }
      const end = inlineClose(input, i + 1);
      if (end !== -1) {
        pushMath(input.slice(i + 1, end), false);
        i = end + 1;
        continue;
      }
    }
    text += ch;
    i++;
  }
  if (text) out.push({ kind: "text", text });
  return out;
}

/* ---------------- LaTeX -> readable plain text ---------------- */

const SYMBOLS: Record<string, string> = {
  rightarrow: "→", to: "→", longrightarrow: "→", leftarrow: "←", gets: "←",
  leftrightarrow: "↔", Rightarrow: "⇒", Leftrightarrow: "⇔", implies: "⇒",
  rightleftharpoons: "⇌", leftrightharpoons: "⇌", uparrow: "↑", downarrow: "↓",
  times: "×", cdot: "·", div: "÷", pm: "±", mp: "∓", ast: "*",
  le: "≤", leq: "≤", ge: "≥", geq: "≥", ne: "≠", neq: "≠", approx: "≈", sim: "~",
  equiv: "≡", propto: "∝", infty: "∞", degree: "°", circ: "°", prime: "′",
  partial: "∂", nabla: "∇", int: "∫", sum: "∑", prod: "∏", sqrt: "√",
  ldots: "...", cdots: "...", dots: "...", percent: "%",
  alpha: "α", beta: "β", gamma: "γ", delta: "δ", epsilon: "ε", varepsilon: "ε",
  zeta: "ζ", eta: "η", theta: "θ", lambda: "λ", mu: "μ", nu: "ν", xi: "ξ",
  pi: "π", rho: "ρ", sigma: "σ", tau: "τ", phi: "φ", varphi: "φ", chi: "χ",
  psi: "ψ", omega: "ω", Gamma: "Γ", Delta: "Δ", Theta: "Θ", Lambda: "Λ",
  Pi: "Π", Sigma: "Σ", Phi: "Φ", Psi: "Ψ", Omega: "Ω",
  quad: " ", qquad: "  ", left: "", right: "", displaystyle: "",
};

/** Commands whose argument is just shown as-is. */
const UNWRAP = new Set([
  "text", "textrm", "textbf", "textit", "mathrm", "mathbf", "mathit", "mathsf",
  "operatorname", "ce", "pu", "boldsymbol", "mbox", "hat", "bar", "vec", "overline",
]);

/** Reads a {group} or single character at i. Returns [content, next index]. */
function readArg(s: string, i: number): [string, number] {
  while (s[i] === " ") i++;
  if (s[i] !== "{") return [s[i] ?? "", i + 1];
  let depth = 0;
  for (let j = i; j < s.length; j++) {
    if (s[j] === "{") depth++;
    else if (s[j] === "}" && --depth === 0) return [s.slice(i + 1, j), j + 1];
  }
  return [s.slice(i + 1), s.length];
}

/** "(a+b)" for multi-character pieces, "a" for single ones. */
function group(s: string) {
  return s.length > 1 && !/^[\w.]+$/.test(s) ? `(${s})` : s;
}

/**
 * Turns LaTeX into readable plain text, e.g. "\frac{a}{b}" -> "a/b",
 * "\text{H}_2\text{SO}_4" -> "H2SO4", "x^{2}" -> "x^2".
 */
export function latexToPlain(tex: string): string {
  let out = "";
  let i = 0;
  while (i < tex.length) {
    const ch = tex[i];
    if (ch === "\\") {
      const name = /^[a-zA-Z]+/.exec(tex.slice(i + 1))?.[0];
      if (!name) {
        // \, \; \! \  are spacing; \\ is a line break; \{ \} \% \$ are literal.
        const next = tex[i + 1] ?? "";
        out += ",;! \\".includes(next) ? " " : next;
        i += 2;
        continue;
      }
      i += name.length + 1;
      if (name === "frac" || name === "dfrac" || name === "tfrac") {
        const [num, a] = readArg(tex, i);
        const [den, b] = readArg(tex, a);
        out += `${group(latexToPlain(num))}/${group(latexToPlain(den))}`;
        i = b;
      } else if (name === "sqrt") {
        let index = "";
        if (tex[i] === "[") {
          const close = tex.indexOf("]", i);
          index = tex.slice(i + 1, close);
          i = close + 1;
        }
        const [body, next] = readArg(tex, i);
        out += `${index ? `${index}-th root` : "√"}(${latexToPlain(body)})`;
        i = next;
      } else if (UNWRAP.has(name)) {
        const [body, next] = readArg(tex, i);
        out += latexToPlain(body);
        i = next;
      } else {
        const symbol = SYMBOLS[name];
        out += symbol ?? name;
        // TeX drops the space after a letter command: "\Delta G" is "ΔG".
        if (symbol && /^\p{L}$/u.test(symbol)) while (tex[i] === " ") i++;
      }
    } else if (ch === "_" || ch === "^") {
      const [body, next] = readArg(tex, i + 1);
      const plain = latexToPlain(body);
      // Subscripts are written inline (H2O); superscripts keep a caret (x^2).
      out += ch === "_" ? (/^[\w+-]+$/.test(plain) ? plain : `_${group(plain)}`) : `^${group(plain)}`;
      i = next;
    } else if (ch === "{" || ch === "}") {
      i++;
    } else if (ch === "~") {
      out += " ";
      i++;
    } else {
      out += ch;
      i++;
    }
  }
  return out.replace(/[ \t]{2,}/g, " ");
}

/** Replaces every math segment in the text with readable plain text. */
export function mathToPlainText(text: string) {
  if (!mayContainMath(text)) return text;
  return splitMath(text)
    .map((seg) => (seg.kind === "text" ? seg.text : latexToPlain(seg.tex).trim()))
    .join("");
}
