/**
 * Text from Word (.docx) and PowerPoint (.pptx) files, read in the browser. Both are zip files of
 * XML, so a small zip library and a scan over the few tags that carry text are enough. The file
 * itself is never uploaded, and the library loads only when such a file is added.
 */

export type OfficeKind = "word" | "powerpoint";

/** By name, not type: Windows without Office gives these files no type at all. */
export function officeKind(fileName: string): OfficeKind | null {
  if (/\.docx$/i.test(fileName)) return "word";
  if (/\.pptx$/i.test(fileName)) return "powerpoint";
  return null;
}

/** Word and PowerPoint files from before 2007, which aren't zip files. */
export function isOldOffice(fileName: string) {
  return /\.(doc|ppt)$/i.test(fileName);
}

/** `parts`: one text per slide, in the order they're shown; a Word document is a single part. */
export type OfficeText = { parts: string[] };

/** The file is damaged, password-protected or not really a Word or PowerPoint file. */
export class OfficeOpenError extends Error {}

/** Most text one XML file inside may unzip to: real documents are far smaller; a "zip bomb" isn't. */
const MAX_XML_BYTES = 30 * 1024 * 1024;

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

function decode(text: string) {
  return text.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(amp|lt|gt|quot|apos));/gi, (whole, hex, dec, name) => {
    if (name) return ENTITIES[name.toLowerCase()];
    const code = hex ? parseInt(hex, 16) : Number(dec);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  });
}

function attr(tag: string, name: string) {
  const match = tag.match(new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`));
  return match ? decode(match[1] ?? match[2]) : null;
}

/** What equation parts read as: a fraction is (a)/(b), a power x^(2), a root √(x). */
const MATH_OPEN: Record<string, string> = {
  "m:num": "(",
  "m:den": "/(",
  "m:sup": "^(",
  "m:sub": "_(",
  "m:rad": "√(",
  "m:d": "(",
};

/** The readable text of one Word or PowerPoint XML part: a line per paragraph, table cells split by " | ". */
export function xmlText(xml: string) {
  const source = xml
    // Drawings come twice, new format and old: read them once.
    .replace(/<mc:Fallback\b[^>]*>[\s\S]*?<\/mc:Fallback>/g, "")
    // Slide numbers and dates that PowerPoint fills in.
    .replace(/<a:fld\b[^>]*type="(?:slidenum|datetime)[^>]*>[\s\S]*?<\/a:fld>/g, "")
    // The sign of a sum or integral is a setting, not text; without one it's an integral.
    .replace(/<m:naryPr>([\s\S]*?)<\/m:naryPr>/g, (_, settings: string) => {
      return `<m:t>${settings.match(/<m:chr\b[^>]*m:val="([^"]*)"/)?.[1] || "∫"}</m:t>`;
    });

  let out = "";
  let reading = false;
  let raised = false;
  let cells = 0;
  for (const [token] of source.matchAll(/<[^>]+>|[^<]+/g)) {
    if (token[0] !== "<") {
      if (!reading) continue;
      const text = decode(token);
      // "x²" is stored as a raised 2: without a mark it would read as "x2".
      out += raised && text.trim() ? `^${text}` : text;
      continue;
    }
    const closing = token[1] === "/";
    const empty = token.endsWith("/>");
    const name = token.match(/^<\/?([\w:]+)/)?.[1] ?? "";
    switch (name) {
      case "w:t":
      case "a:t":
      case "m:t":
        reading = !closing && !empty;
        break;
      case "w:r":
      case "a:r":
        raised = false;
        break;
      case "w:vertAlign":
        raised = attr(token, "w:val") === "superscript";
        break;
      case "a:rPr":
        if (!closing) raised = Number(attr(token, "baseline") ?? 0) > 0;
        break;
      case "w:tab":
        // Also a setting inside <w:tabs>, where it has a position.
        if (!attr(token, "w:pos")) out += " ";
        break;
      case "w:br":
      case "w:cr":
      case "a:br":
        if (!closing) out += cells ? " " : "\n";
        break;
      case "w:p":
      case "a:p":
        if (closing || empty) out += cells ? " " : "\n";
        break;
      case "w:tc":
      case "a:tc":
        if (empty) break;
        cells += closing ? -1 : 1;
        if (closing) out = `${out.trimEnd()} | `;
        break;
      case "w:tr":
      case "a:tr":
        if (closing) out = `${out.replace(/[ |]+$/, "")}\n`;
        break;
      default:
        if (MATH_OPEN[name] && !empty) out += closing ? ")" : MATH_OPEN[name];
    }
  }
  return out
    .replace(/[_^]\(\s*\)/g, "")
    .replace(/[ \t\u00a0]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

type Relation = { type: string; target: string };

/** The files a part points to, by relationship id, with full paths inside the zip. */
function relations(xml: string, folder: string) {
  const found = new Map<string, Relation>();
  for (const [tag] of xml.matchAll(/<(?:\w+:)?Relationship\s[^>]*>/g)) {
    const id = attr(tag, "Id");
    const target = attr(tag, "Target");
    if (!id || !target || attr(tag, "TargetMode") === "External") continue;
    // "../notesSlides/notesSlide1.xml" and "/ppt/slides/slide1.xml" both occur.
    const path: string[] = [];
    for (const step of (target.startsWith("/") ? target : `${folder}/${target}`).split("/")) {
      if (step === "..") path.pop();
      else if (step && step !== ".") path.push(step);
    }
    found.set(id, { type: attr(tag, "Type")?.split("/").pop() ?? "", target: path.join("/") });
  }
  return found;
}

const folderOf = (path: string) => path.split("/").slice(0, -1).join("/");
const relsOf = (path: string) => `${folderOf(path)}/_rels/${path.split("/").pop()}.rels`;

/** Reads the text of a .docx or .pptx. Throws OfficeOpenError when it can't be opened. */
export async function readOffice(bytes: Uint8Array, kind: OfficeKind): Promise<OfficeText> {
  const { unzipSync, strFromU8 } = await import("fflate");
  let files: Record<string, Uint8Array>;
  try {
    // Only the XML that can hold text: pictures and videos stay zipped.
    files = unzipSync(bytes, {
      filter: ({ name, originalSize }) =>
        originalSize <= MAX_XML_BYTES &&
        (/^_rels\/\.rels$|^word\/document\d*\.xml$/.test(name) ||
          /^ppt\/(?:presentation\d*\.xml|slides\/|notesSlides\/|diagrams\/data|_rels\/)/.test(name)) &&
        /\.(?:xml|rels)$/.test(name),
    });
  } catch {
    throw new OfficeOpenError("not a readable zip");
  }
  const read = (path: string) => (files[path] ? strFromU8(files[path]) : "");

  const main = [...relations(read("_rels/.rels"), "").values()].find((r) => r.type === "officeDocument")?.target;
  const xml = main ? read(main) : "";
  if (!main || !xml) throw new OfficeOpenError("no main document");
  if (kind === "word") return { parts: [xmlText(xml)] };

  // Slide files aren't numbered in the order they're shown: the presentation lists the order.
  const slides = relations(read(relsOf(main)), folderOf(main));
  const parts: string[] = [];
  for (const [tag] of xml.matchAll(/<p:sldId\s[^>]*>/g)) {
    const path = slides.get(attr(tag, "r:id") ?? "")?.target;
    if (!path) continue;
    const linked = [...relations(read(relsOf(path)), folderOf(path)).values()];
    const textOf = (type: string) =>
      linked
        .filter((r) => r.type === type)
        .map((r) => xmlText(read(r.target)))
        .filter(Boolean)
        .join("\n");
    const notes = textOf("notesSlide");
    // SmartArt (process diagrams, cycles) keeps its words in its own file.
    parts.push([xmlText(read(path)), textOf("diagramData"), notes && `Speaker notes: ${notes}`].filter(Boolean).join("\n"));
  }
  return { parts };
}

/** Text for the AI from slides `from`..`to` (1-based, inclusive), or a whole Word document. */
export function officeText(parts: string[], kind: OfficeKind, from: number, to: number) {
  if (kind === "word") return parts.join("\n\n");
  return parts
    .slice(from - 1, to)
    .map((text, i) => `[Slide ${from + i}]\n${text}`)
    .join("\n\n");
}

/** Under this, a document has nothing to make a kit from. */
const MIN_CHARS = 80;
/** Under this many characters a slide on average, the slides are pictures with a title. */
const MIN_CHARS_PER_SLIDE = 40;

/** Whether the file has enough text of its own; if not, its content is probably in pictures. */
export function hasEnoughText({ parts }: OfficeText, kind: OfficeKind) {
  const chars = parts.reduce((sum, p) => sum + p.length, 0);
  return chars >= MIN_CHARS && (kind === "word" || chars >= MIN_CHARS_PER_SLIDE * parts.length);
}
