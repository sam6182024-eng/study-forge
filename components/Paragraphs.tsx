import { FormattedText } from "./FormattedText";

/** Renders text with blank-line-separated paragraphs as separate <p> elements. */
export function Paragraphs({ text, className }: { text: string; className?: string }) {
  const paragraphs = text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
  return (
    <div className={className}>
      {paragraphs.map((para, i) => (
        <p key={i}><FormattedText text={para} /></p>
      ))}
    </div>
  );
}
