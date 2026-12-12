"use client";

/**
 * Browser-only PDF helpers: page counts, text extraction for a page range
 * (pdf.js), and cutting a page range into a smaller PDF (pdf-lib) for scanned
 * documents that have to be read as images. Both libraries are large, so
 * they load only when a PDF is actually added.
 */

type PdfJs = typeof import("pdfjs-dist");
let pdfjsPromise: Promise<PdfJs> | null = null;

function loadPdfJs() {
  pdfjsPromise ??= import("pdfjs-dist").then((pdfjs) => {
    pdfjs.GlobalWorkerOptions.workerSrc = new URL(
      "pdfjs-dist/build/pdf.worker.min.mjs",
      import.meta.url,
    ).toString();
    return pdfjs;
  });
  return pdfjsPromise;
}

/** Opens a PDF; call `close` when done to free the worker's copy. */
async function openPdf(file: File) {
  const pdfjs = await loadPdfJs();
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  const doc = await task.promise.catch((error) => {
    void task.destroy();
    throw error;
  });
  return { doc, close: () => void task.destroy() };
}

/** Number of pages, or null if pdf.js can't open it (e.g. password-protected). */
export async function pdfPageCount(file: File): Promise<number | null> {
  try {
    const { doc, close } = await openPdf(file);
    const pages = doc.numPages;
    close();
    return pages;
  } catch {
    return null;
  }
}

/** Below this many characters per page on average, treat the PDF as scanned. */
const MIN_CHARS_PER_PAGE = 120;

/**
 * Text of pages `from`..`to` (1-based, inclusive), or null when the PDF has
 * little or no text layer (scanned pages), so it must be read as images.
 */
export async function extractPdfText(file: File, from: number, to: number): Promise<string | null> {
  const { doc, close } = await openPdf(file);
  try {
    const pages: string[] = [];
    for (let n = from; n <= Math.min(to, doc.numPages); n++) {
      const page = await doc.getPage(n);
      const content = await page.getTextContent();
      let text = "";
      for (const item of content.items) {
        if (!("str" in item)) continue;
        text += item.str + (item.hasEOL ? "\n" : " ");
      }
      pages.push(text.replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim());
      page.cleanup();
    }
    const chars = pages.reduce((sum, p) => sum + p.length, 0);
    if (chars < MIN_CHARS_PER_PAGE * pages.length) return null;
    return pages.map((p, i) => `[Page ${from + i}]\n${p}`).join("\n\n");
  } finally {
    close();
  }
}

/** A new PDF holding only pages `from`..`to` (1-based, inclusive). */
export async function slicePdf(file: File, from: number, to: number): Promise<File> {
  const { PDFDocument } = await import("pdf-lib");
  const source = await PDFDocument.load(await file.arrayBuffer(), { ignoreEncryption: true });
  if (from === 1 && to >= source.getPageCount()) return file;
  // No timestamps, so the same range always gives the same bytes (and cache key).
  const out = await PDFDocument.create({ updateMetadata: false });
  const indices = Array.from({ length: to - from + 1 }, (_, i) => from - 1 + i);
  const pages = await out.copyPages(source, indices);
  pages.forEach((p) => out.addPage(p));
  const bytes = await out.save();
  const name = file.name.replace(/\.pdf$/i, "") + ` (pages ${from}-${to}).pdf`;
  return new File([bytes as BlobPart], name, { type: "application/pdf" });
}
