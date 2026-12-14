"use client";

import { useState } from "react";
import { FileDown, FileBraces, LoaderCircle } from "lucide-react";
import { exportKitJson } from "@/lib/export";
import { pdfCanShow } from "@/lib/pdf-text";
import type { SavedKit } from "@/lib/store";
import { ShareButton } from "./ShareButton";
import { showToast } from "./Toast";

const BUTTON =
  "flex items-center gap-1.5 rounded-lg border border-line bg-bg/60 px-3 py-2 text-sm text-muted transition hover:bg-surface-2 hover:text-ink disabled:opacity-50";

/**
 * `onPrint` opens the browser's print window on the summary. The PDF download's fonts only cover
 * Latin letters, so kits in other alphabets (Arabic, Cyrillic, Chinese...) are printed that way,
 * where "Save as PDF" keeps every letter.
 */
export function ExportButtons({ saved, onPrint }: { saved: SavedKit; onPrint: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function exportPdf() {
    if (!pdfCanShow(saved.kit)) {
      showToast("The PDF download only supports Latin letters, so your browser's print window opens instead. Choose \"Save as PDF\" there.");
      onPrint();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      // jsPDF is large, so it is only loaded when someone actually exports.
      const { exportStudyGuidePdf } = await import("@/lib/pdf");
      await exportStudyGuidePdf(saved);
    } catch (e) {
      console.error(e);
      setError("Couldn't create the PDF. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col items-start gap-1.5 sm:items-end">
      <div className="flex flex-wrap items-start gap-2 sm:justify-end">
        <ShareButton kit={saved.kit} className={BUTTON} />
        <button
          onClick={() => exportKitJson(saved.kit)}
          title="Download this kit as a JSON backup"
          className={BUTTON}
        >
          <FileBraces className="size-4" /> <span className="hidden sm:inline">Export</span> JSON
        </button>
        <button
          onClick={exportPdf}
          disabled={busy}
          title="Download a printable study guide"
          className={BUTTON}
        >
          {busy ? <LoaderCircle className="size-4 animate-spin" /> : <FileDown className="size-4" />}
          <span className="hidden sm:inline">Export</span> PDF
        </button>
      </div>
      {error && (
        <p role="alert" className="text-xs text-bad">
          {error}
        </p>
      )}
    </div>
  );
}
