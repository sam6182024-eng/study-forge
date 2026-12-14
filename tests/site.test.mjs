/**
 * Unit tests for lib/site.ts: the agent Markdown, the Markdown 404 and the JSON-LD.
 * Run with `npm test` (Node's built-in test runner; Node 24 runs the TypeScript directly).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  jsonLdScript,
  notFoundMarkdown,
  SITE_DESCRIPTION,
  SITE_KEYWORDS,
  SITE_NAME,
  SITE_PAGES,
  SITE_URL,
  siteJsonLd,
  siteMarkdown,
  siteUrl,
} from "../lib/site.ts";
import { llmsTxtProblems, markdownLinks } from "./llms-format.mjs";

test("site Markdown follows the llms.txt format", () => {
  assert.deepEqual(llmsTxtProblems(siteMarkdown()), []);
});

test("site Markdown starts with the name and the summary", () => {
  const lines = siteMarkdown().split("\n");
  assert.equal(lines[0], `# ${SITE_NAME}`);
  assert.equal(lines[2], `> ${SITE_DESCRIPTION}`);
});

test("site Markdown tells agents when to use StudyForge and how", () => {
  const md = siteMarkdown();
  assert.match(md, /\*\*When to use StudyForge\.\*\*/);
  assert.match(md, /\*\*How an agent should use it\.\*\*/);
  assert.match(md, /no public API/);
});

test("site Markdown links every page in the sitemap list, with absolute URLs", () => {
  const links = markdownLinks(siteMarkdown());
  for (const page of SITE_PAGES) assert.ok(links.includes(siteUrl(page.path)), `missing ${page.path}`);
  for (const link of links) assert.ok(link.startsWith(SITE_URL), `not absolute: ${link}`);
});

test("the Markdown 404 explains the error and links to llms.txt and the sitemap", () => {
  const md = notFoundMarkdown();
  assert.ok(md.startsWith("# Page not found\n"));
  assert.ok(md.length >= 20);
  const links = markdownLinks(md);
  assert.ok(links.includes(`${SITE_URL}/llms.txt`));
  assert.ok(links.includes(`${SITE_URL}/sitemap.xml`));
});

test("siteUrl gives the bare domain for / and appends other paths", () => {
  assert.equal(siteUrl("/"), SITE_URL);
  assert.equal(siteUrl("/about"), `${SITE_URL}/about`);
});

test("JSON-LD describes a free web application", () => {
  const ld = siteJsonLd();
  assert.equal(ld["@context"], "https://schema.org");
  assert.equal(ld["@type"], "WebApplication");
  assert.equal(ld.name, SITE_NAME);
  assert.equal(ld.url, SITE_URL);
  assert.equal(ld.description, SITE_DESCRIPTION);
  assert.equal(ld.offers["@type"], "Offer");
  assert.equal(ld.offers.price, "0");
  assert.equal(ld.keywords, SITE_KEYWORDS.join(", "));
});

test("every JSON-LD keyword appears in the home page's own text", () => {
  // The home page's visible copy lives in these files.
  // JSX wraps long lines, so compare with whitespace collapsed.
  const copy = ["components/StudyStudio.tsx", "components/InputCard.tsx", "components/Landing.tsx"]
    .map((f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8"))
    .join("\n")
    .toLowerCase()
    .replace(/\s+/g, " ");
  for (const keyword of SITE_KEYWORDS) assert.ok(copy.includes(keyword), `"${keyword}" isn't on the home page`);
});

test("jsonLdScript escapes < so the payload can't close its script tag", () => {
  const out = jsonLdScript({ name: "</script><script>alert(1)</script>" });
  assert.ok(!out.includes("<"));
  assert.deepEqual(JSON.parse(out), { name: "</script><script>alert(1)</script>" });
});
