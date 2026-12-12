"use client";

import { createContext, Fragment, use, useState } from "react";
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

/** Text with its math rendered (no bold handling). */
function MathText({ text }: { text: string }) {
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

/** Inside a provider with `hidden`, bold key terms are blurred until clicked (Cloze mode). */
export const ClozeContext = createContext<{ hidden: boolean }>({ hidden: false });

function ClozeTerm({ children }: { children: React.ReactNode }) {
  const [revealed, setRevealed] = useState(false);
  if (revealed) return <strong className="rounded bg-accent-soft px-0.5 font-semibold">{children}</strong>;
  return (
    <button
      type="button"
      onClick={() => setRevealed(true)}
      aria-label="Hidden key term. Click to reveal."
      title="Click to reveal"
      className="cloze-hidden rounded bg-surface-2 px-1 font-semibold text-ink blur-[5px] transition select-none hover:blur-[4px] focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none print:blur-none"
    >
      {children}
    </button>
  );
}

const BOLD = /\*\*(.+?)\*\*/g;

/**
 * Shows study text with **bold** key terms and math rendered: $...$ and
 * \(...\) inline, $$...$$ and \[...\] as a centred block. Anything KaTeX
 * can't parse is shown as readable plain text instead of raw LaTeX. Plain
 * Unicode (H₂O, →, Δ) passes straight through.
 */
export function FormattedText({ text }: { text: string }) {
  const { hidden } = use(ClozeContext);
  if (!text.includes("**")) return <MathText text={text} />;
  const parts: React.ReactNode[] = [];
  let last = 0;
  for (const match of text.matchAll(BOLD)) {
    const at = match.index ?? 0;
    if (at > last) parts.push(<MathText key={`t${at}`} text={text.slice(last, at)} />);
    const inner = <MathText text={match[1]} />;
    parts.push(
      hidden ? (
        <ClozeTerm key={`b${at}`}>{inner}</ClozeTerm>
      ) : (
        <strong key={`b${at}`} className="font-semibold">
          {inner}
        </strong>
      ),
    );
    last = at + match[0].length;
  }
  if (last < text.length) parts.push(<MathText key="end" text={text.slice(last)} />);
  return <>{parts}</>;
}
