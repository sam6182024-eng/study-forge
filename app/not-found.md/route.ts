import { notFoundMarkdown } from "@/lib/site";

/**
 * A 404 in Markdown, for agents that ask for text/markdown at an address with no page.
 * next.config.ts rewrites those requests here as a fallback, after every real route has missed.
 */
export function GET() {
  return new Response(notFoundMarkdown(), {
    status: 404,
    headers: { "Content-Type": "text/markdown; charset=utf-8", Vary: "Accept" },
  });
}
