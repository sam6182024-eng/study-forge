"use client";

import { useEffect, useRef, useState } from "react";
import {
  CircleAlert,
  ClipboardType,
  CloudUpload,
  FileText,
  LoaderCircle,
  Sparkles,
  X,
} from "lucide-react";
import {
  ACCEPTED_MIME_TYPES,
  MAX_FILE_BYTES,
  MAX_FILES,
  MAX_PAGES,
  MAX_PASTE_CHARS,
  MAX_TOTAL_BYTES,
  type DetailLevel,
  type KitStyle,
} from "@/lib/schema";
import { KitOptionsPanel } from "@/components/KitOptionsPanel";

export type PendingFile = {
  id: string;
  file: File;
  previewUrl: string | null;
  /** PDFs only: page count; undefined while counting, null if it couldn't be read. */
  pages?: number | null;
  /** PDFs only: chosen page range (1-based, either order while typing). */
  from: number;
  to: number;
};

export type InputMode = "file" | "text";

/** Minimum pasted text the API accepts. */
export const MIN_TEXT_CHARS = 80;

const isPdf = (f: PendingFile) => f.file.type === "application/pdf";

/** The chosen range, ordered and clamped to the document. */
export function pageRange(f: PendingFile) {
  const max = typeof f.pages === "number" ? f.pages : 1;
  const clamp = (n: number) => Math.min(max, Math.max(1, Math.round(n) || 1));
  const a = clamp(f.from);
  const b = clamp(f.to);
  return { from: Math.min(a, b), to: Math.max(a, b) };
}

/** Pages this generation would read: each image counts as one. */
export function selectedPages(files: PendingFile[]) {
  return files.reduce((sum, f) => {
    if (!isPdf(f) || typeof f.pages !== "number") return sum + 1;
    const { from, to } = pageRange(f);
    return sum + (to - from + 1);
  }, 0);
}

/** Whether the inputs are ready to send, and if not, why. */
export function inputProblem(mode: InputMode, files: PendingFile[], text: string): string | null {
  if (mode === "text") {
    const n = text.trim().length;
    if (n === 0) return "Paste your notes to get started.";
    if (n < MIN_TEXT_CHARS) return "Add a few more sentences to build a kit from.";
    if (n > MAX_PASTE_CHARS) return `Text is over the ${MAX_PASTE_CHARS.toLocaleString()}-character limit.`;
    return null;
  }
  if (files.length === 0) return "Add a file to get started.";
  if (files.some((f) => isPdf(f) && f.pages === undefined)) return "Counting PDF pages...";
  const pages = selectedPages(files);
  if (pages > MAX_PAGES) return `Choose at most ${MAX_PAGES} pages per kit (${pages} selected).`;
  return null;
}

type Props = {
  mode: InputMode;
  onModeChange: (mode: InputMode) => void;
  files: PendingFile[];
  onFilesChange: (files: PendingFile[]) => void;
  text: string;
  onTextChange: (text: string) => void;
  detail: DetailLevel;
  onDetailChange: (detail: DetailLevel) => void;
  styles: KitStyle[];
  onStylesChange: (styles: KitStyle[]) => void;
  focus: string;
  onFocusChange: (focus: string) => void;
  onGenerate: () => void;
  loading: boolean;
  loadingMessage?: string;
  error: string | null;
};

const ACCEPT = ".pdf,.png,.jpg,.jpeg,.webp," + ACCEPTED_MIME_TYPES.join(",");

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

const MODES: { id: InputMode; label: string; icon: typeof CloudUpload }[] = [
  { id: "file", label: "Upload File", icon: CloudUpload },
  { id: "text", label: "Paste Text", icon: ClipboardType },
];

const DETAILS: { id: DetailLevel; label: string; hint: string }[] = [
  { id: "cram", label: "Cram", hint: "Quick" },
  { id: "standard", label: "Standard", hint: "Detailed" },
];

export function InputCard({
  mode,
  onModeChange,
  files,
  onFilesChange,
  text,
  onTextChange,
  detail,
  onDetailChange,
  styles,
  onStylesChange,
  focus,
  onFocusChange,
  onGenerate,
  loading,
  loadingMessage,
  error,
}: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  // Latest files, for async page counting and unmount cleanup.
  const filesRef = useRef(files);
  const changeRef = useRef(onFilesChange);
  useEffect(() => {
    filesRef.current = files;
    changeRef.current = onFilesChange;
  });
  useEffect(
    () => () => filesRef.current.forEach((f) => f.previewUrl && URL.revokeObjectURL(f.previewUrl)),
    [],
  );

  // Count pages of newly added PDFs, then default their range to what still fits.
  useEffect(() => {
    const pending = files.filter((f) => isPdf(f) && f.pages === undefined);
    if (pending.length === 0) return;
    let cancelled = false;
    void (async () => {
      const { pdfPageCount } = await import("@/lib/pdf-client");
      for (const target of pending) {
        const pages = await pdfPageCount(target.file);
        if (cancelled) return;
        const current = filesRef.current;
        if (!current.some((f) => f.id === target.id)) continue;
        const others = selectedPages(current.filter((f) => f.id !== target.id && f.pages !== undefined));
        const budget = Math.max(1, MAX_PAGES - others);
        changeRef.current(
          current.map((f) =>
            f.id === target.id ? { ...f, pages, from: 1, to: pages ? Math.min(pages, budget) : 1 } : f,
          ),
        );
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [files]);

  const totalBytes = files.reduce((s, f) => s + f.file.size, 0);
  const pagesSelected = selectedPages(files);
  const problem = inputProblem(mode, files, text);
  const textLength = text.length;

  function addFiles(list: FileList | File[]) {
    const incoming = Array.from(list);
    const next = [...files];
    const problems: string[] = [];
    let total = totalBytes;

    for (const file of incoming) {
      if (!(ACCEPTED_MIME_TYPES as readonly string[]).includes(file.type)) {
        problems.push(`${file.name}: unsupported type`);
        continue;
      }
      if (file.size > MAX_FILE_BYTES) {
        problems.push(`${file.name}: larger than ${formatBytes(MAX_FILE_BYTES)}`);
        continue;
      }
      if (next.length >= MAX_FILES) {
        problems.push(`Max ${MAX_FILES} files`);
        break;
      }
      if (total + file.size > MAX_TOTAL_BYTES) {
        problems.push(`${file.name}: total would exceed ${formatBytes(MAX_TOTAL_BYTES)}`);
        continue;
      }
      if (next.some((f) => f.file.name === file.name && f.file.size === file.size)) continue;
      total += file.size;
      next.push({
        id: crypto.randomUUID(),
        file,
        previewUrl: file.type.startsWith("image/") ? URL.createObjectURL(file) : null,
        from: 1,
        to: 1,
      });
    }
    setNotice(problems.length ? problems.join(" · ") : null);
    onFilesChange(next);
  }

  function remove(id: string) {
    const target = files.find((f) => f.id === id);
    if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
    onFilesChange(files.filter((f) => f.id !== id));
  }

  function setRange(id: string, field: "from" | "to", value: string) {
    onFilesChange(files.map((f) => (f.id === id ? { ...f, [field]: Number(value) } : f)));
  }

  return (
    <div className="rounded-2xl border border-line bg-surface p-5">
      <div role="tablist" aria-label="Input type" className="flex rounded-lg border border-line bg-bg/60 p-1 text-sm">
        {MODES.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            id={`input-tab-${id}`}
            role="tab"
            aria-selected={mode === id}
            aria-controls={mode === id ? "input-panel" : undefined}
            disabled={loading}
            onClick={() => onModeChange(id)}
            className={`flex min-w-0 flex-1 items-center justify-center gap-1.5 rounded-md px-2 py-1.5 leading-snug transition min-[400px]:px-3 min-[400px]:whitespace-nowrap disabled:opacity-60 ${
              mode === id ? "bg-surface font-medium text-ink shadow-sm" : "text-muted hover:text-ink"
            }`}
          >
            <Icon className="size-4" /> {label}
          </button>
        ))}
      </div>

      {mode === "file" ? (
        <div role="tabpanel" id="input-panel" aria-labelledby="input-tab-file">
          {/* Outside the drop zone: an input can't sit inside role="button". The zone clicks it. */}
          <input
            ref={inputRef}
            type="file"
            aria-label="Choose files to upload"
            tabIndex={-1}
            multiple
            accept={ACCEPT}
            className="hidden"
            onChange={(e) => {
              if (e.target.files) addFiles(e.target.files);
              e.target.value = "";
            }}
          />
          <div
            role="button"
            tabIndex={0}
            onClick={() => inputRef.current?.click()}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                inputRef.current?.click();
              }
            }}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              if (!loading) addFiles(e.dataTransfer.files);
            }}
            aria-disabled={loading}
            className={`mt-4 flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-7 text-center transition outline-none focus-visible:ring-2 focus-visible:ring-accent ${
              dragging
                ? "border-accent bg-accent-soft"
                : "border-line bg-surface-2/50 hover:border-accent/60 hover:bg-surface-2"
            } ${loading ? "pointer-events-none opacity-60" : ""}`}
          >
            <CloudUpload className={`size-8 ${dragging ? "text-accent" : "text-muted"}`} />
            <p className="mt-3 text-sm font-medium">
              {dragging ? "Drop to add" : "Drag & drop files here"}
            </p>
            <p className="mt-1 text-xs text-muted">
              or <span className="font-medium text-accent">browse</span> · PDF, PNG,
              JPG, WEBP · up to {MAX_PAGES} pages per kit
            </p>
          </div>

          {notice && (
            <p className="mt-3 flex items-start gap-2 rounded-lg bg-warn-soft px-3 py-2 text-xs text-warn">
              <CircleAlert className="mt-0.5 size-3.5 shrink-0" /> {notice}
            </p>
          )}

          {files.length > 0 && (
            <ul className="mt-4 space-y-2">
              {files.map((f) => {
                const { id, file, previewUrl, pages } = f;
                const range = pageRange(f);
                return (
                  <li key={id} className="rounded-lg border border-line bg-bg/60 p-2">
                    <div className="flex items-center gap-3">
                      {previewUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={previewUrl}
                          alt=""
                          className="size-10 shrink-0 rounded-md border border-line object-cover"
                        />
                      ) : (
                        <span className="grid size-10 shrink-0 place-items-center rounded-md bg-bad-soft text-bad">
                          <FileText className="size-5" />
                        </span>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm">{file.name}</p>
                        <p className="text-xs text-muted">
                          {isPdf(f) ? "PDF" : file.type.split("/")[1].toUpperCase()} ·{" "}
                          {formatBytes(file.size)}
                          {isPdf(f) &&
                            (pages === undefined
                              ? " · counting pages..."
                              : pages === null
                                ? " · page count unavailable"
                                : ` · ${pages} page${pages === 1 ? "" : "s"}`)}
                        </p>
                      </div>
                      <button
                        onClick={() => remove(id)}
                        disabled={loading}
                        aria-label={`Remove ${file.name}`}
                        className="rounded-md p-1.5 text-muted transition hover:bg-surface-2 hover:text-ink disabled:opacity-40"
                      >
                        <X className="size-4" />
                      </button>
                    </div>
                    {isPdf(f) && typeof pages === "number" && pages > 1 && (
                      <div className="mt-2 flex items-center gap-2 border-t border-line pt-2 text-xs text-muted">
                        <span>Pages</span>
                        <input
                          type="number"
                          min={1}
                          max={pages}
                          value={f.from || ""}
                          disabled={loading}
                          onChange={(e) => setRange(id, "from", e.target.value)}
                          onBlur={() => onFilesChange(files.map((x) => (x.id === id ? { ...x, ...range } : x)))}
                          aria-label={`First page of ${file.name}`}
                          className="w-14 rounded-md border border-line bg-surface px-2 py-1 text-ink tabular-nums"
                        />
                        <span>to</span>
                        <input
                          type="number"
                          min={1}
                          max={pages}
                          value={f.to || ""}
                          disabled={loading}
                          onChange={(e) => setRange(id, "to", e.target.value)}
                          onBlur={() => onFilesChange(files.map((x) => (x.id === id ? { ...x, ...range } : x)))}
                          aria-label={`Last page of ${file.name}`}
                          className="w-14 rounded-md border border-line bg-surface px-2 py-1 text-ink tabular-nums"
                        />
                        <span className="ml-auto tabular-nums">
                          {range.to - range.from + 1} of {pages}
                        </span>
                      </div>
                    )}
                  </li>
                );
              })}
              <li
                className={`px-1 text-right text-xs tabular-nums ${
                  pagesSelected > MAX_PAGES ? "font-medium text-bad" : "text-muted"
                }`}
              >
                {files.length} file{files.length === 1 ? "" : "s"} · {pagesSelected} / {MAX_PAGES} pages
              </li>
            </ul>
          )}
        </div>
      ) : (
        <div role="tabpanel" id="input-panel" aria-labelledby="input-tab-text" className="mt-4">
          <label htmlFor="paste-notes" className="sr-only">
            Paste your notes
          </label>
          <textarea
            id="paste-notes"
            value={text}
            disabled={loading}
            onChange={(e) => onTextChange(e.target.value.slice(0, MAX_PASTE_CHARS))}
            placeholder="Paste lecture notes, a textbook passage or an article..."
            rows={10}
            className="block w-full resize-y rounded-xl border border-line bg-bg/60 px-3 py-2.5 text-sm leading-6 outline-none placeholder:text-muted focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-60"
          />
          <p
            className={`mt-1.5 text-right text-xs tabular-nums ${
              textLength >= MAX_PASTE_CHARS ? "text-warn" : "text-muted"
            }`}
          >
            {textLength.toLocaleString()} / {MAX_PASTE_CHARS.toLocaleString()} characters
          </p>
        </div>
      )}

      <fieldset className="mt-4 min-w-0">
        <legend className="text-xs font-medium text-muted">Detail level</legend>
        <div className="mt-1.5 grid grid-cols-2 gap-2">
          {DETAILS.map(({ id, label, hint }) => (
            <button
              key={id}
              type="button"
              aria-pressed={detail === id}
              disabled={loading}
              onClick={() => onDetailChange(id)}
              className={`rounded-lg border px-3 py-2 text-sm transition disabled:opacity-60 ${
                detail === id
                  ? "border-accent bg-accent-soft font-medium text-ink"
                  : "border-line bg-surface text-muted hover:bg-surface-2 hover:text-ink"
              }`}
            >
              {label}{" "}
              <span className={`text-xs font-normal ${detail === id ? "text-ink/75" : "text-muted"}`}>({hint})</span>
            </button>
          ))}
        </div>
      </fieldset>

      <KitOptionsPanel
        styles={styles}
        onStylesChange={onStylesChange}
        focus={focus}
        onFocusChange={onFocusChange}
        disabled={loading}
      />

      {error && (
        <p
          role="alert"
          className="mt-4 flex items-start gap-2 rounded-lg bg-bad-soft px-3 py-2.5 text-sm text-bad"
        >
          <CircleAlert className="mt-0.5 size-4 shrink-0" /> {error}
        </p>
      )}

      <button
        onClick={onGenerate}
        disabled={problem !== null || loading}
        title={problem ?? undefined}
        className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-accent px-4 py-3 text-sm font-medium text-accent-ink transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
      >
        {loading ? (
          <>
            <LoaderCircle className="size-4 animate-spin" /> {loadingMessage ?? "Forging your study kit..."}
          </>
        ) : (
          <>
            <Sparkles className="size-4" /> Generate Study Kit
          </>
        )}
      </button>
      {!loading && problem && (mode === "text" ? text.length > 0 : files.length > 0) && (
        <p className="mt-2 text-center text-xs text-muted">{problem}</p>
      )}
    </div>
  );
}
