"use client";

import { useState } from "react";
import { FileDown, FileBraces, LoaderCircle } from "lucide-react";
import { exportKitJson } from "@/lib/export";
import type { SavedKit } from "@/lib/store";
import { ShareButton } from "./ShareButton";

const BUTTON =
  "flex items-center gap-1.5 rounded-lg border border-line bg-bg/60 px-3 py-2 text-sm text-muted transition hover:bg-surface-2 hover:text-ink disabled:opacity-50";

export function ExportButtons({ saved }: { saved: SavedKit }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function exportPdf() {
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
