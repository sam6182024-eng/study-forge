"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  CircleAlert,
  ClipboardType,
  CloudUpload,
  FileText,
  LoaderCircle,
  Plus,
  RotateCcw,
  X,
} from "lucide-react";
import {
  ACCEPTED_MIME_TYPES,
  MAX_FILE_BYTES,
  MAX_FILES,
  MAX_PAGES,
  MAX_PASTE_CHARS,
  MAX_TEXT_CHARS,
  MAX_TEXT_PAGES,
  MAX_TOTAL_BYTES,
  type DetailLevel,
  type KitStyle,
} from "@/lib/schema";
import { KitOptionsPanel } from "@/components/KitOptionsPanel";
import { LOCALE } from "@/lib/locale";
import { hasEnoughText, isOldOffice, officeKind, officeText, readOffice } from "@/lib/office-text";

export type PendingFile = {
  id: string;
  file: File;
  previewUrl: string | null;
  /** PDFs: page count; undefined while counting, null if it couldn't be read. PowerPoint: slide count. */
  pages?: number | null;
  /** PDFs: whether the pages have text of their own, rather than being scans. */
  hasText?: boolean;
  /** Word and PowerPoint: the text, one part per slide; undefined while it's being read. */
  parts?: string[];
  /** PDFs and PowerPoint: chosen page or slide range (1-based, either order while typing). */
  from: number;
  to: number;
};

export type InputMode = "file" | "text";

/** Minimum pasted text the API accepts. */
export const MIN_TEXT_CHARS = 80;

/** The main call to action, the same wherever it appears. */
export const CREATE_LABEL = "Create my free study kit";

const isPdf = (f: PendingFile) => f.file.type === "application/pdf";
export const isOffice = (f: PendingFile) => officeKind(f.file.name) !== null;

/** The text of a Word document, or of the chosen slides. */
export function chosenText(f: PendingFile) {
  const kind = officeKind(f.file.name);
  if (!kind || !f.parts) return "";
  const { from, to } = pageRange(f);
  return officeText(f.parts, kind, from, to);
}

/** Word and PowerPoint text chosen in all. */
const officeChars = (files: PendingFile[]) => files.reduce((sum, f) => sum + chosenText(f).length, 0);

/** The chosen range, ordered and clamped to the document. */
export function pageRange(f: PendingFile) {
  const max = typeof f.pages === "number" ? f.pages : 1;
  const clamp = (n: number) => Math.min(max, Math.max(1, Math.round(n) || 1));
  const a = clamp(f.from);
  const b = clamp(f.to);
  return { from: Math.min(a, b), to: Math.max(a, b) };
}

/** Pages this generation would read: each image counts as one. Word and PowerPoint count by their text instead. */
export function selectedPages(files: PendingFile[]) {
  return files.reduce((sum, f) => {
    if (isOffice(f)) return sum;
    if (!isPdf(f) || typeof f.pages !== "number") return sum + 1;
    const { from, to } = pageRange(f);
    return sum + (to - from + 1);
  }, 0);
}

/** The most pages these files can use: fewer once any has to be read as a picture. */
export function pageLimit(files: PendingFile[]) {
  const pictures = files.some((f) => !isOffice(f) && !(isPdf(f) && (f.pages === undefined || f.hasText)));
  return pictures ? MAX_PAGES : MAX_TEXT_PAGES;
}

const COUNTING = "Counting PDF pages...";
const READING = "Reading your file...";
/** Room left for each file's name when several are joined (see prepareFiles in StudyStudio). */
const MAX_OFFICE_CHARS = MAX_TEXT_CHARS - 4_000;

/** Whether the inputs are ready to send, and if not, why. */
export function inputProblem(mode: InputMode, files: PendingFile[], text: string): string | null {
  if (mode === "text") {
    const n = text.trim().length;
    if (n === 0) return "Paste your notes to get started.";
    if (n < MIN_TEXT_CHARS) return "Add a few more sentences to build a kit from.";
    if (n > MAX_PASTE_CHARS) return `Text is over the ${MAX_PASTE_CHARS.toLocaleString(LOCALE)}-character limit.`;
    return null;
  }
  if (files.length === 0) return "Add a file to get started.";
  if (files.some((f) => isPdf(f) && f.pages === undefined)) return COUNTING;
  if (files.some((f) => isOffice(f) && !f.parts)) return READING;
  if (officeChars(files) > MAX_OFFICE_CHARS) {
    return files.some((f) => (f.pages ?? 0) > 1 && isOffice(f))
      ? "That's too much text for one kit. Choose fewer slides."
      : "That's too much text for one kit. Copy the part you need into Paste text instead.";
  }
  const pages = selectedPages(files);
  const limit = pageLimit(files);
  if (pages > limit) {
    return limit === MAX_PAGES
      ? `Kits with photos or scanned pages can use up to ${MAX_PAGES} pages (${pages} selected).`
      : `Choose at most ${MAX_TEXT_PAGES} pages per kit (${pages} selected).`;
  }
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

const ACCEPT = ".pdf,.docx,.pptx,.png,.jpg,.jpeg,.webp," + ACCEPTED_MIME_TYPES.join(",");
const FORMATS = ["PDF", "WORD", "POWERPOINT", "JPG", "PNG", "WEBP"];

/** The most slides from the start whose text still fits in one kit (at least one). */
function slidesThatFit(parts: string[], room: number) {
  let to = parts.length;
  while (to > 1 && officeText(parts, "powerpoint", 1, to).length > room) to--;
  return to;
}

/** What a file is, in a word: phones and computers without Office give Word files no type. */
function formatName(file: File) {
  const kind = officeKind(file.name);
  if (kind) return kind === "word" ? "Word" : "PowerPoint";
  return file.type === "application/pdf" ? "PDF" : file.type.split("/")[1].toUpperCase();
}

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1).replace(/\.0$/, "")} MB`;
}

const MODES: { id: InputMode; label: string; icon: typeof CloudUpload }[] = [
  { id: "file", label: "Upload files", icon: CloudUpload },
  { id: "text", label: "Paste text", icon: ClipboardType },
];

const DETAILS: { id: DetailLevel; label: string; hint: string }[] = [
  { id: "cram", label: "Cram", hint: "Quick review" },
  { id: "standard", label: "Standard", hint: "In detail" },
];

/** The upload card: files or pasted text, a few options, and the Create button. Its id is the "Create" buttons' target. */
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
  const textRef = useRef<HTMLTextAreaElement>(null);
  const [dragging, setDragging] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  /** Create was pressed before the notes were ready: say what's missing. */
  const [tried, setTried] = useState(false);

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
      const { pdfInfo } = await import("@/lib/pdf-client");
      for (const target of pending) {
        const { pages, hasText } = await pdfInfo(target.file);
        if (cancelled) return;
        const current = filesRef.current;
        if (!current.some((f) => f.id === target.id)) continue;
        const others = selectedPages(current.filter((f) => f.id !== target.id && f.pages !== undefined));
        const counted = current.map((f) => (f.id === target.id ? { ...f, pages, hasText } : f));
        const budget = Math.max(1, pageLimit(counted) - others);
        changeRef.current(
          counted.map((f) => (f.id === target.id ? { ...f, from: 1, to: pages ? Math.min(pages, budget) : 1 } : f)),
        );
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [files]);

  // Read newly added Word and PowerPoint files here in the browser. One with nothing to read is
  // taken off the list with the reason, so it never reaches the AI.
  useEffect(() => {
    const pending = files.filter((f) => isOffice(f) && !f.parts);
    if (pending.length === 0) return;
    let cancelled = false;
    void (async () => {
      for (const target of pending) {
        const { name } = target.file;
        const kind = officeKind(name)!;
        let parts: string[] | null = null;
        let trouble = "";
        try {
          const office = await readOffice(new Uint8Array(await target.file.arrayBuffer()), kind);
          if (hasEnoughText(office, kind)) parts = office.parts;
          else
            trouble = `${name} has very little text: its content may be in pictures, which can't be read from ${
              kind === "word" ? "Word" : "PowerPoint"
            } files. Save it as a PDF and add that instead.`;
        } catch {
          trouble = `${name} couldn't be opened. If it has a password, remove it, or save the file as a PDF and add that instead.`;
        }
        if (cancelled) return;
        const current = filesRef.current;
        if (!current.some((f) => f.id === target.id)) continue;
        if (!parts) {
          setNotice(trouble);
          changeRef.current(current.filter((f) => f.id !== target.id));
          return; // the shorter list starts this again for any file still waiting
        }
        const read = parts;
        const room = MAX_OFFICE_CHARS - officeChars(current);
        changeRef.current(
          current.map((f) =>
            f.id === target.id
              ? { ...f, parts: read, pages: read.length, from: 1, to: kind === "word" ? 1 : slidesThatFit(read, room) }
              : f,
          ),
        );
        return;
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
  const trimmedLength = text.trim().length;
  const started = mode === "text" ? text.length > 0 : files.length > 0;
  const counting = problem === COUNTING || problem === READING;

  function addFiles(list: FileList | File[]) {
    const incoming = Array.from(list);
    const next = [...files];
    const problems: string[] = [];
    let total = totalBytes;

    for (const file of incoming) {
      if (isOldOffice(file.name)) {
        problems.push(
          `${file.name} is in an older format. Open it and save it as ${/ppt$/i.test(file.name) ? ".pptx" : ".docx"} or PDF, then add it again.`,
        );
        continue;
      }
      if (!officeKind(file.name) && !(ACCEPTED_MIME_TYPES as readonly string[]).includes(file.type)) {
        problems.push(`${file.name} isn't a PDF, Word, PowerPoint or image file (PNG, JPG, WEBP). Save it as a PDF first.`);
        continue;
      }
      if (file.size > MAX_FILE_BYTES) {
        problems.push(`${file.name} is larger than ${formatBytes(MAX_FILE_BYTES)}.`);
        continue;
      }
      if (next.length >= MAX_FILES) {
        problems.push(`A kit can use up to ${MAX_FILES} files.`);
        break;
      }
      if (total + file.size > MAX_TOTAL_BYTES) {
        problems.push(`${file.name} would take the total over ${formatBytes(MAX_TOTAL_BYTES)}.`);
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
    setNotice(problems.length ? problems.join(" ") : null);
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

  /** Creates the kit, or, when the notes aren't ready, points to what's missing. */
  function create() {
    if (loading) return;
    if (problem === null) {
      setTried(false);
      onGenerate();
      return;
    }
    setTried(true);
    if (mode === "file" && files.length === 0) inputRef.current?.click();
    else if (mode === "text") textRef.current?.focus();
  }

  const dropZone = (compact: boolean) => (
    <div
      role="button"
      tabIndex={0}
      data-create-focus=""
      // The big zone (nothing chosen yet): "Create" buttons elsewhere open the file picker through it.
      data-create-open={compact ? undefined : ""}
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
      // Leaving for a child element (the icon, a line of text) isn't leaving the zone.
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        if (!loading) addFiles(e.dataTransfer.files);
      }}
      aria-disabled={loading}
      aria-describedby="upload-formats"
      className={`group flex cursor-pointer rounded-xl border-2 border-dashed text-center transition outline-none focus-visible:ring-2 focus-visible:ring-accent ${
        compact ? "items-center justify-center gap-2 px-4 py-3" : "flex-col items-center justify-center px-4 py-8"
      } ${
        dragging
          ? "border-accent bg-accent-soft"
          : "border-line bg-bg/50 hover:border-accent/60 hover:bg-surface-2/70"
      } ${loading ? "pointer-events-none opacity-60" : ""}`}
    >
      {compact ? (
        <>
          <Plus className="size-4 text-accent" aria-hidden />
          <span className="text-sm font-medium">{dragging ? "Drop to add" : "Add more files"}</span>
        </>
      ) : (
        <>
          <span
            className={`grid size-12 place-items-center rounded-full transition ${
              dragging ? "bg-accent text-accent-ink" : "bg-accent-soft text-accent group-hover:scale-105"
            }`}
          >
            <CloudUpload className="size-6" aria-hidden />
          </span>
          <p className="mt-3 text-[15px] font-medium">
            {dragging ? (
              "Drop to add your notes"
            ) : (
              <>
                <span className="pointer-coarse:hidden">Drag and drop your notes here</span>
                <span className="hidden pointer-coarse:inline">Tap to add your notes</span>
              </>
            )}
          </p>
          <p className="mt-1 text-sm text-muted">
            <span className="pointer-coarse:hidden">
              or <span className="font-medium text-accent">browse your files</span>
            </span>
            <span className="hidden pointer-coarse:inline">Choose a file or take a photo</span>
          </p>
        </>
      )}
    </div>
  );

  return (
    <div
      id="create"
      data-cta=""
      className="scroll-mt-24 rounded-2xl border border-line bg-surface p-5 shadow-card sm:p-6"
    >
      <div className="mb-4">
        <h2 className="text-base font-semibold tracking-tight">Create your study kit</h2>
        <p className="mt-0.5 text-sm text-muted">Add your notes, then press Create.</p>
      </div>

      <div role="tablist" aria-label="Input type" className="flex rounded-xl border border-line bg-bg/60 p-1 text-sm">
        {MODES.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            id={`input-tab-${id}`}
            role="tab"
            aria-selected={mode === id}
            aria-controls={mode === id ? "input-panel" : undefined}
            disabled={loading}
            onClick={() => {
              setTried(false);
              onModeChange(id);
            }}
            className={`flex min-h-10 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 leading-snug transition min-[400px]:px-3 min-[400px]:whitespace-nowrap disabled:opacity-60 ${
              mode === id ? "bg-surface font-medium text-ink shadow-card" : "text-muted hover:text-ink"
            }`}
          >
            <Icon className={`size-4 ${mode === id ? "text-accent" : ""}`} aria-hidden /> {label}
          </button>
        ))}
      </div>

      {mode === "file" ? (
        <div role="tabpanel" id="input-panel" aria-labelledby="input-tab-file" className="mt-4">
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
          {files.length === 0 && dropZone(false)}
          <div
            id="upload-formats"
            className={`mt-3 flex-wrap items-center justify-center gap-x-2 gap-y-1.5 text-xs text-muted ${files.length ? "sr-only" : "flex"}`}
          >
            <span className="flex gap-1">
              {FORMATS.map((f) => (
                <span key={f} className="rounded-md border border-line bg-bg/60 px-1.5 py-0.5 font-mono text-[10px] font-medium tracking-wide">
                  {f}
                </span>
              ))}
            </span>
            <span>
              Up to {MAX_TEXT_PAGES} PDF pages, or {MAX_PAGES} photos or scanned pages
            </span>
          </div>

          {notice && (
            <p role="alert" className="mt-3 flex items-start gap-2 rounded-lg border border-warn/25 bg-warn-soft px-3 py-2 text-xs leading-5 text-warn">
              <CircleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden /> {notice}
            </p>
          )}

          {files.length > 0 && (
            <ul className="mt-4 space-y-2">
              {files.map((f) => {
                const { id, file, previewUrl, pages } = f;
                const range = pageRange(f);
                const slides = officeKind(file.name) === "powerpoint";
                return (
                  <li key={id} className="fade-in rounded-xl border border-line bg-bg/60 p-2.5">
                    <div className="flex items-center gap-3">
                      {previewUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={previewUrl}
                          alt=""
                          className="size-10 shrink-0 rounded-lg border border-line object-cover"
                        />
                      ) : (
                        <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-bad-soft text-bad">
                          <FileText className="size-5" aria-hidden />
                        </span>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{file.name}</p>
                        <p className="flex items-center gap-1 text-xs text-muted">
                          {formatName(file)} · {formatBytes(file.size)}
                          {isOffice(f) &&
                            (!f.parts ? (
                              <>
                                {" "}
                                · <LoaderCircle className="size-3 animate-spin" aria-hidden /> reading
                              </>
                            ) : (
                              `${slides ? ` · ${pages} slide${pages === 1 ? "" : "s"}` : ""} · text only`
                            ))}
                          {isPdf(f) &&
                            (pages === undefined ? (
                              <>
                                {" "}
                                · <LoaderCircle className="size-3 animate-spin" aria-hidden /> counting pages
                              </>
                            ) : pages === null ? (
                              " · couldn't count pages"
                            ) : (
                              ` · ${pages} page${pages === 1 ? "" : "s"}`
                            ))}
                        </p>
                      </div>
                      <button
                        onClick={() => remove(id)}
                        disabled={loading}
                        aria-label={`Remove ${file.name}`}
                        className="grid size-9 shrink-0 place-items-center rounded-lg text-muted transition hover:bg-surface-2 hover:text-ink disabled:opacity-40"
                      >
                        <X className="size-4" />
                      </button>
                    </div>
                    {(isPdf(f) || slides) && typeof pages === "number" && pages > 1 && (
                      <div className="mt-2.5 flex items-center gap-2 border-t border-line pt-2.5 text-xs text-muted">
                        <span>{slides ? "Slides" : "Pages"}</span>
                        <input
                          type="number"
                          inputMode="numeric"
                          min={1}
                          max={pages}
                          value={f.from || ""}
                          disabled={loading}
                          onChange={(e) => setRange(id, "from", e.target.value)}
                          onBlur={() => onFilesChange(files.map((x) => (x.id === id ? { ...x, ...range } : x)))}
                          aria-label={`First ${slides ? "slide" : "page"} of ${file.name}`}
                          className="h-9 w-16 rounded-lg border border-line bg-surface px-2 text-sm text-ink tabular-nums"
                        />
                        <span>to</span>
                        <input
                          type="number"
                          inputMode="numeric"
                          min={1}
                          max={pages}
                          value={f.to || ""}
                          disabled={loading}
                          onChange={(e) => setRange(id, "to", e.target.value)}
                          onBlur={() => onFilesChange(files.map((x) => (x.id === id ? { ...x, ...range } : x)))}
                          aria-label={`Last ${slides ? "slide" : "page"} of ${file.name}`}
                          className="h-9 w-16 rounded-lg border border-line bg-surface px-2 text-sm text-ink tabular-nums"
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
                  pagesSelected > pageLimit(files) ? "font-medium text-bad" : "text-muted"
                }`}
              >
                {files.length} file{files.length === 1 ? "" : "s"}
                {files.some((f) => !isOffice(f)) && ` · ${pagesSelected} / ${pageLimit(files)} pages`}
              </li>
              {files.some(isOffice) && (
                <li className="px-1 text-xs text-muted">
                  Pictures in Word and PowerPoint files aren&apos;t read. If they matter, save the file as a PDF and add
                  that instead.
                </li>
              )}
              {files.length < MAX_FILES && <li>{dropZone(true)}</li>}
            </ul>
          )}
        </div>
      ) : (
        <div role="tabpanel" id="input-panel" aria-labelledby="input-tab-text" className="mt-4">
          <label htmlFor="paste-notes" className="sr-only">
            Paste your notes
          </label>
          <textarea
            ref={textRef}
            id="paste-notes"
            data-create-focus=""
            value={text}
            disabled={loading}
            onChange={(e) => onTextChange(e.target.value.slice(0, MAX_PASTE_CHARS))}
            placeholder="Paste lecture notes, a textbook passage or an article..."
            rows={10}
            className="block w-full resize-y rounded-xl border border-line bg-bg/60 px-3.5 py-3 text-base leading-6 outline-none placeholder:text-muted focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/30 disabled:opacity-60 sm:text-sm"
          />
          <p className="mt-1.5 flex items-center justify-between gap-3 text-xs tabular-nums text-muted">
            <span>
              {trimmedLength > 0 && trimmedLength < MIN_TEXT_CHARS
                ? `${MIN_TEXT_CHARS - trimmedLength} more characters needed`
                : trimmedLength >= MIN_TEXT_CHARS
                  ? "Ready to go"
                  : `At least ${MIN_TEXT_CHARS} characters`}
            </span>
            <span className="flex items-center gap-2">
              {text.length > 0 && !loading && (
                <button
                  type="button"
                  onClick={() => {
                    onTextChange("");
                    textRef.current?.focus();
                  }}
                  className="-my-2 rounded px-1 py-2 underline-offset-2 hover:text-ink hover:underline"
                >
                  Clear
                </button>
              )}
              <span className={textLength >= MAX_PASTE_CHARS ? "text-warn" : ""}>
                {textLength.toLocaleString(LOCALE)} / {MAX_PASTE_CHARS.toLocaleString(LOCALE)}
              </span>
            </span>
          </p>
        </div>
      )}

      <fieldset className="mt-5 min-w-0">
        <legend className="text-xs font-medium text-muted">Detail level</legend>
        <div className="mt-1.5 grid grid-cols-2 gap-2">
          {DETAILS.map(({ id, label, hint }) => (
            <button
              key={id}
              type="button"
              aria-pressed={detail === id}
              disabled={loading}
              onClick={() => onDetailChange(id)}
              className={`flex min-h-12 flex-col items-center justify-center rounded-xl border px-3 py-1.5 text-sm leading-tight transition disabled:opacity-60 ${
                detail === id
                  ? "border-accent bg-accent-soft font-medium text-ink"
                  : "border-line bg-surface text-muted hover:bg-surface-2 hover:text-ink"
              }`}
            >
              {label}
              <span className={`mt-0.5 text-xs font-normal ${detail === id ? "text-ink/75" : "text-muted"}`}>{hint}</span>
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
        <div role="alert" className="mt-4 rounded-xl border border-bad/25 bg-bad-soft px-3.5 py-3 text-sm text-bad">
          <p className="flex items-start gap-2">
            <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span>{error}</span>
          </p>
          {problem === null && !loading && (
            <button
              type="button"
              onClick={create}
              className="mt-2 ml-6 inline-flex items-center gap-1.5 font-medium underline-offset-4 hover:underline"
            >
              <RotateCcw className="size-3.5" aria-hidden /> Try again
            </button>
          )}
        </div>
      )}

      <button
        onClick={create}
        disabled={loading || counting}
        aria-describedby={problem && (tried || started) ? "create-hint" : undefined}
        className="mt-5 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-accent px-4 py-3 text-[15px] font-medium text-accent-ink shadow-card transition hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50"
      >
        {loading ? (
          <>
            <LoaderCircle className="size-4 shrink-0 animate-spin" aria-hidden />
            <span className="text-sm text-balance">{loadingMessage ?? "Creating your study kit..."}</span>
          </>
        ) : (
          <>
            {CREATE_LABEL} <ArrowRight className="size-4" aria-hidden />
          </>
        )}
      </button>
      {!loading && problem && (tried || started) ? (
        <p id="create-hint" role={tried ? "status" : undefined} className="mt-2 text-center text-xs text-muted">
          {problem}
        </p>
      ) : (
        !loading && (
          <p className="mt-3 text-center text-xs text-muted">
            Usually ready in about a minute ·{" "}
            <Link href="/privacy" className="underline underline-offset-2 hover:text-ink">
              How your files are handled
            </Link>
          </p>
        )
      )}
    </div>
  );
}
