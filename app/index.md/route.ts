import { siteMarkdown } from "@/lib/site";

/**
 * The home page as Markdown. Requests for / that accept text/markdown are rewritten here
 * (see next.config.ts); browsers still get the HTML page.
 */
export function GET() {
  return new Response(siteMarkdown(), {
    headers: { "Content-Type": "text/markdown; charset=utf-8", Vary: "Accept" },
  });
}
