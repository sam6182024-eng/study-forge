/**
 * Checks text against the llms.txt format (https://llmstxt.org/#format):
 *   1. an H1 with the site's name (the only required part)
 *   2. a blockquote summary
 *   3. details: any Markdown except headings
 *   4. H2 sections, each a list of links: "- [name](url)" with optional ": notes"
 * Returns a list of problems; empty means the text follows the format.
 */
export function llmsTxtProblems(text) {
  const problems = [];
  const lines = text.split("\n");
  let i = 0;
  const skipBlank = () => {
    while (i < lines.length && lines[i].trim() === "") i++;
  };

  skipBlank();
  if (!/^# \S/.test(lines[i] ?? "")) problems.push("must start with an H1 (# Name)");
  i++;
  skipBlank();
  if (!(lines[i] ?? "").startsWith("> ")) problems.push("the H1 should be followed by a blockquote summary");

  let section = null;
  for (; i < lines.length; i++) {
    const line = lines[i];
    if (line.startsWith("## ")) {
      section = line.slice(3);
      continue;
    }
    if (/^#{1,6} /.test(line)) {
      problems.push(`line ${i + 1}: only H2 headings may follow the H1: ${line}`);
      continue;
    }
    if (section !== null && line.trim() !== "" && !/^- \[[^\]]+\]\([^)\s]+\)(: .+)?$/.test(line)) {
      problems.push(`line ${i + 1}: section "${section}" must contain only "- [name](url): notes" items: ${line}`);
    }
  }
  return problems;
}

/** The URLs linked from Markdown text. */
export function markdownLinks(text) {
  return [...text.matchAll(/\[[^\]]+\]\(([^)\s]+)\)/g)].map((m) => m[1]);
}
