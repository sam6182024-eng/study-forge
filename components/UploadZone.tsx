"use client";

import { useEffect, useRef, useState } from "react";
import { CircleAlert, CloudUpload, FileText, LoaderCircle, Sparkles, X } from "lucide-react";
import {
  ACCEPTED_MIME_TYPES,
  MAX_FILE_BYTES,
  MAX_FILES,
  MAX_TOTAL_BYTES,
} from "@/lib/schema";

export type PendingFile = {
  id: string;
  file: File;
  previewUrl: string | null;
};

type Props = {
  files: PendingFile[];
  onFilesChange: (files: PendingFile[]) => void;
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

export function UploadZone({
  files,
  onFilesChange,
  onGenerate,
  loading,
  loadingMessage,
  error,
}: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  // Revoke object URLs for previews when the component unmounts.
  const filesRef = useRef(files);
  useEffect(() => {
    filesRef.current = files;
  }, [files]);
  useEffect(
    () => () => filesRef.current.forEach((f) => f.previewUrl && URL.revokeObjectURL(f.previewUrl)),
    [],
  );

  const totalBytes = files.reduce((s, f) => s + f.file.size, 0);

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

  return (
    <section className="rounded-2xl border border-line bg-surface p-5">
      <h2 className="text-sm font-semibold">Upload study material</h2>
      <p className="mt-1 text-xs text-muted">PDFs and images of notes, slides or textbook pages.</p>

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
        className={`mt-4 flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-8 text-center transition outline-none focus-visible:ring-2 focus-visible:ring-accent ${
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
          or <span className="text-accent underline underline-offset-2">browse</span> · PDF, PNG,
          JPG, WEBP · up to {formatBytes(MAX_FILE_BYTES)} each
        </p>
        <input
          ref={inputRef}
          type="file"
          multiple
          accept={ACCEPT}
          className="hidden"
          onChange={(e) => {
            if (e.target.files) addFiles(e.target.files);
            e.target.value = "";
          }}
        />
      </div>

      {notice && (
        <p className="mt-3 flex items-start gap-2 rounded-lg bg-warn-soft px-3 py-2 text-xs text-warn">
          <CircleAlert className="mt-0.5 size-3.5 shrink-0" /> {notice}
        </p>
      )}

      {files.length > 0 && (
        <ul className="mt-4 space-y-2">
          {files.map(({ id, file, previewUrl }) => (
            <li
              key={id}
              className="flex items-center gap-3 rounded-lg border border-line bg-bg/60 p-2"
            >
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
                  {file.type === "application/pdf" ? "PDF" : file.type.split("/")[1].toUpperCase()}{" "}
                  · {formatBytes(file.size)}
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
            </li>
          ))}
          <li className="px-1 text-right text-xs text-muted">
            {files.length} file{files.length === 1 ? "" : "s"} · {formatBytes(totalBytes)}
          </li>
        </ul>
      )}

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
        disabled={files.length === 0 || loading}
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
    </section>
  );
}
