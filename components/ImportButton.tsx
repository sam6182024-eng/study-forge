"use client";

import { useRef, useState } from "react";
import { CircleAlert, FileUp } from "lucide-react";
import { parseImportedKit } from "@/lib/export";
import { saveKit } from "@/lib/store";

const MAX_IMPORT_BYTES = 5 * 1024 * 1024;

/** Loads a kit exported with "Export JSON". Saves it locally; never calls the API. */
export function ImportButton({
  onImported,
  disabled,
}: {
  onImported: (id: string) => void;
  disabled?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);

  async function handle(file: File) {
    setError(null);
    try {
      if (file.size > MAX_IMPORT_BYTES) throw new Error("That file is too large to be a study kit.");
      const kit = parseImportedKit(await file.text());
      onImported(saveKit(kit, [file.name]).id);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't import that file.");
    }
  }

  return (
    <div>
      <button
        onClick={() => inputRef.current?.click()}
        disabled={disabled}
        title="Load a kit saved with Export JSON"
        className="flex w-full items-center justify-center gap-2 rounded-lg border border-line bg-surface px-3 py-2 text-sm text-muted transition hover:bg-surface-2 hover:text-ink disabled:opacity-40"
      >
        <FileUp className="size-4" /> Import JSON kit
      </button>
      <input
        ref={inputRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void handle(file);
          e.target.value = "";
        }}
      />
      {error && (
        <p
          role="alert"
          className="mt-2 flex items-start gap-2 rounded-lg bg-bad-soft px-3 py-2 text-xs text-bad"
        >
          <CircleAlert className="mt-0.5 size-3.5 shrink-0" /> {error}
        </p>
      )}
    </div>
  );
}
