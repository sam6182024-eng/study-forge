"use client";

/**
 * Inline script that runs during HTML parsing (before first paint) without
 * triggering React's dev warning about rendering <script> tags. On the client
 * it renders as inert text/plain; suppressHydrationWarning covers the type
 * mismatch. On the server it has no type, which HTML reads as JavaScript.
 * See next/dist/docs/app/guides/preventing-flash-before-hydration.md.
 */
export function InlineScript({ html }: { html: string }) {
  return (
    <script
      type={typeof window === "undefined" ? undefined : "text/plain"}
      suppressHydrationWarning
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
