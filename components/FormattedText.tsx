import { Fragment } from "react";
import katex from "katex";
// Adds \ce{...} and \pu{...} for chemical formulas and units.
import "katex/contrib/mhchem";
import { latexToPlain, mayContainMath, splitMath } from "@/lib/math";

// Rendering is pure, so remember results: cards and questions re-render often.
const cache = new Map<string, string | null>();

function renderMath(tex: string, display: boolean) {
  const key = `${display ? "D" : "I"}${tex}`;
  let html = cache.get(key);
  if (html === undefined) {
    try {
      // trust stays false (the default), so imported kits can't inject links or HTML.
      html = katex.renderToString(tex, {
        displayMode: display,
        throwOnError: true,
        strict: "ignore",
        maxSize: 20,
      });
    } catch {
      html = null;
    }
    if (cache.size >= 2000) cache.clear();
    cache.set(key, html);
  }
  return html;
}

/**
 * Shows study text with its math rendered: $...$ and \(...\) inline, $$...$$
 * and \[...\] as a centred block. Anything KaTeX can't parse is shown as
 * readable plain text instead of raw LaTeX. Plain Unicode (H₂O, →, Δ) passes
 * straight through.
 */
export function FormattedText({ text }: { text: string }) {
  if (!mayContainMath(text)) return text;
  return (
    <>
      {splitMath(text).map((seg, i) => {
        if (seg.kind === "text") return <Fragment key={i}>{seg.text}</Fragment>;
        const html = renderMath(seg.tex, seg.display);
        return html ? (
          <span key={i} dangerouslySetInnerHTML={{ __html: html }} />
        ) : (
          <Fragment key={i}>{latexToPlain(seg.tex)}</Fragment>
        );
      })}
    </>
  );
}
