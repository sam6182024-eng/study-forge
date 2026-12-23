/** The parts of a pdf.js text item used here. */
export type PdfTextItem = { str: string; dir: string; transform: number[]; width: number; hasEOL: boolean };

const isRtl = (item: PdfTextItem | undefined) => item?.dir === "rtl";
const isSpace = (item: PdfTextItem) => !item.str.trim();

const MIRROR: Record<string, string> = { "(": ")", ")": "(", "[": "]", "]": "[", "«": "»", "»": "«" };

/** Punctuation on its own in a backwards line: ".(" on the page is read ")." */
function turned(item: PdfTextItem): PdfTextItem {
  if (/[\p{L}\p{N}]/u.test(item.str)) return item;
  return { ...item, str: [...item.str].reverse().map((c) => MIRROR[c] ?? c).join("") };
}

/**
 * Some programs (Chrome, for one) save Arabic and Hebrew as single letters from left to right, so
 * the text reads backwards. Puts such a line back in reading order, keeping any numbers or English
 * in it the right way round. Lines already in order come back as they are.
 */
function readingOrder(line: PdfTextItem[]) {
  const x = line.filter(isRtl).map((item) => item.transform[4]);
  let right = 0;
  for (let i = 1; i < x.length; i++) right += Math.sign(x[i] - x[i - 1]);
  if (right <= 0) return line;

  const out: PdfTextItem[] = [];
  let other: PdfTextItem[] = [];
  const flush = () => {
    // Spaces around a number belong to the line, not to the number.
    while (other.length && isSpace(other[0])) out.push(other.shift()!);
    const after: PdfTextItem[] = [];
    while (other.length && isSpace(other[other.length - 1])) after.unshift(other.pop()!);
    out.push(...other.reverse(), ...after);
    other = [];
  };
  for (const item of [...line].reverse()) {
    if (isRtl(item)) {
      flush();
      out.push(item);
    } else {
      other.push(turned(item));
    }
  }
  flush();
  return out;
}

/** A page's text from its pdf.js items. */
export function joinItems(items: PdfTextItem[]) {
  let text = "";
  let line: PdfTextItem[] = [];
  const endLine = (newline: boolean) => {
    if (line.some(isRtl)) {
      // Arabic letters join up, so a word is often split over several items; real gaps have their own space item.
      text += readingOrder(line)
        .map((item) => item.str)
        .join("")
        // The joined-up letter shapes some PDFs store, as ordinary letters.
        .replace(/[\uFB1D-\uFDFF\uFE70-\uFEFC]/g, (c) => c.normalize("NFKC"));
      text += newline ? "\n" : " ";
    } else {
      line.forEach((item, i) => (text += item.str + (newline && i === line.length - 1 ? "\n" : " ")));
    }
    line = [];
  };
  for (const item of items) {
    line.push(item);
    if (item.hasEOL) endLine(true);
  }
  if (line.length) endLine(false);
  return text;
}
