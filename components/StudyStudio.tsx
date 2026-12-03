"use client";

import { useState } from "react";
import { BookOpen, Layers, ListChecks } from "lucide-react";
import type { StudyKit, UploadPayloadFile } from "@/lib/schema";
import { quizPercent, saveKit, useHistory } from "@/lib/store";
import { Header } from "./Header";
import { ImportButton } from "./ImportButton";
import { UploadZone, type PendingFile } from "./UploadZone";
import { LOADING_STEPS, Workspace, WorkspaceSkeleton } from "./Workspace";

function readAsDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error(`Could not read ${file.name}`));
    reader.readAsDataURL(file);
  });
}

export function StudyStudio() {
  const history = useHistory();
  const [files, setFiles] = useState<PendingFile[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [loadingMessage, setLoadingMessage] = useState<string>(LOADING_STEPS[0]);
  const [error, setError] = useState<string | null>(null);

  const active = history.find((k) => k.id === activeId) ?? null;

  async function generate() {
    if (files.length === 0 || isLoading) return;
    setIsLoading(true);
    setLoadingMessage(LOADING_STEPS[0]);
    setError(null);
    let advance: ReturnType<typeof setTimeout> | undefined;
    try {
      const payload: UploadPayloadFile[] = await Promise.all(
        files.map(async ({ file }) => ({
          name: file.name,
          mimeType: file.type,
          data: await readAsDataUrl(file),
        })),
      );
      // The model call is one request with no progress events, so move to the
      // final step after a short wait rather than faking a percentage.
      setLoadingMessage(LOADING_STEPS[1]);
      advance = setTimeout(() => setLoadingMessage(LOADING_STEPS[2]), 5000);
      const res = await fetch("/api/generate-study-kit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ files: payload }),
      });
      const json = (await res.json().catch(() => null)) as
        | { kit: StudyKit }
        | { error: string }
        | null;
      if (!res.ok || !json || !("kit" in json)) {
        throw new Error(
          json && "error" in json ? json.error : `Request failed (${res.status}).`,
        );
      }
      const entry = saveKit(
        json.kit,
        files.map((f) => f.file.name),
      );
      setActiveId(entry.id);
      files.forEach((f) => f.previewUrl && URL.revokeObjectURL(f.previewUrl));
      setFiles([]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      clearTimeout(advance);
      setIsLoading(false);
    }
  }

  return (
    <>
      <Header
        activeId={activeId}
        onSelect={(id) => {
          setActiveId(id);
          setError(null);
        }}
        onNew={() => setActiveId(null)}
      />
      <main className="mx-auto grid w-full max-w-7xl flex-1 gap-6 px-4 py-6 sm:px-6 lg:grid-cols-[360px_1fr] lg:items-start">
        <aside className="lg:sticky lg:top-22">
          <UploadZone
            files={files}
            onFilesChange={setFiles}
            onGenerate={generate}
            loading={isLoading}
            loadingMessage={loadingMessage}
            error={error}
          />
          <ImportButton
            disabled={isLoading}
            onImported={(id) => {
              setActiveId(id);
              setError(null);
            }}
          />
          {history.length > 0 && (
            <div className="mt-4 hidden rounded-2xl border border-line bg-surface p-4 lg:block">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">
                Recent kits
              </h2>
              <ul className="mt-2 space-y-0.5">
                {history.slice(0, 6).map((k) => (
                  <li key={k.id}>
                    <button
                      onClick={() => setActiveId(k.id)}
                      className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-sm transition hover:bg-surface-2 ${
                        k.id === activeId ? "bg-accent-soft text-ink" : "text-muted"
                      }`}
                    >
                      <span className="truncate">{k.kit.title}</span>
                      {quizPercent(k.quizResult) != null && (
                        <span className="ml-auto shrink-0 text-xs tabular-nums">
                          {quizPercent(k.quizResult)}%
                        </span>
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </aside>

        <div className="min-w-0">
          {isLoading ? (
            <WorkspaceSkeleton message={loadingMessage} />
          ) : active ? (
            <Workspace key={active.id} saved={active} />
          ) : (
            <EmptyState />
          )}
        </div>
      </main>
    </>
  );
}

function EmptyState() {
  const features = [
    { icon: BookOpen, title: "Summary", text: "Overview, key takeaways and a glossary of terms." },
    { icon: Layers, title: "Flashcards", text: "Flip cards with keyboard shortcuts and a review pile." },
    { icon: ListChecks, title: "Exam mode", text: "A quiz that saves your score, then parks misses in Review." },
  ];
  return (
    <section className="flex min-h-[28rem] flex-col items-center justify-center rounded-2xl border border-dashed border-line bg-surface/50 p-8 text-center">
      <h1 className="text-2xl font-semibold tracking-tight">Forge a study kit from your notes</h1>
      <p className="mt-2 max-w-md text-sm leading-6 text-muted">
        Drop in lecture slides, textbook PDFs or photos of handwritten notes. StudyForge reads them
        and builds everything you need to study and self-test.
      </p>
      <div className="mt-8 grid w-full max-w-2xl gap-3 sm:grid-cols-3">
        {features.map(({ icon: Icon, title, text }) => (
          <div key={title} className="rounded-xl border border-line bg-surface p-4 text-left">
            <span className="grid size-8 place-items-center rounded-lg bg-accent-soft text-accent">
              <Icon className="size-4" />
            </span>
            <p className="mt-3 text-sm font-medium">{title}</p>
            <p className="mt-1 text-xs leading-5 text-muted">{text}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
