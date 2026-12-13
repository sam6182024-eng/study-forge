import { siteMarkdown } from "@/lib/site";

/** What StudyForge is and when to use it, for AI agents (see llmstxt.org). Built once per deploy. */
export function GET() {
  return new Response(siteMarkdown(), {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}
