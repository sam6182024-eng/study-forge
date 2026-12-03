"use client";

import { useEffect, useRef, useState } from "react";
import { BookOpen, KeyRound, Layers, ListChecks, X } from "lucide-react";
import type { UploadedFileRef } from "@/lib/schema";
import { quizPercent, saveKit, useHistory } from "@/lib/store";
import { dueCards, useToday } from "@/lib/srs";
import { ApiError, discardUploads, generateKit, uploadFiles } from "@/lib/upload";
import { defaultBackoffSeconds, MAX_AUTO_RETRIES } from "@/lib/retry";
import { getUserKey, setUserKey, useHasUserKey } from "@/lib/user-key";
import { initFake429FromUrl } from "@/lib/dev-fake-429";
import { Header } from "./Header";
import { FormattedText } from "./FormattedText";
import { ImportButton } from "./ImportButton";
import { ApiKeyFallback, RateLimitCountdown, type FallbackReason } from "./RateLimitPanel";
import { UploadZone, type PendingFile } from "./UploadZone";
import { LOADING_STEPS, Workspace, WorkspaceSkeleton, type UploadProgress } from "./Workspace";

/** Number of flashcards due today, shown next to a kit in the sidebar. */
function DueBadge({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <span
      title={`${count} flashcard${count === 1 ? "" : "s"} due`}
      className="ml-auto shrink-0 rounded-full bg-accent-soft px-1.5 text-xs tabular-nums text-accent"
    >
      {count}
    </span>
  );
}

/** Waiting out a 429/503 before the next automatic attempt. */
type RetryWait = { deadline: number; totalSeconds: number; attempt: number };

/** Shown when automatic retries are used up, or a pasted key is rejected. */
type Fallback = { message: string; reason: FallbackReason };

export function StudyStudio() {
  const history = useHistory();
  const today = useToday();
  const hasUserKey = useHasUserKey();
  const [files, setFiles] = useState<PendingFile[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [loadingMessage, setLoadingMessage] = useState<string>(LOADING_STEPS[0]);
  const [uploadProgress, setUploadProgress] = useState<UploadProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [retryWait, setRetryWait] = useState<RetryWait | null>(null);
  const [now, setNow] = useState(0);
  const [fallback, setFallback] = useState<Fallback | null>(null);

  /**
   * Files the server kept with Google after a temporary failure, reused by
   * retries, plus the key they were uploaded with (they belong to that key's
   * Google project).
   */
  const kept = useRef<{ refs: UploadedFileRef[]; userKey: string | null } | null>(null);
  const autoRetries = useRef(0);

  const active = history.find((k) => k.id === activeId) ?? null;
  const busy = isLoading || retryWait !== null;
  const secondsLeft = retryWait ? Math.max(0, Math.ceil((retryWait.deadline - now) / 1000)) : 0;

  /** Gives up the kept uploads and asks the server to delete them from Google. */
  function dropUploads(options?: { keepalive?: boolean }) {
    const k = kept.current;
    kept.current = null;
    if (k) void discardUploads(k.refs, k.userKey, options);
  }

  /** One attempt: upload (unless a retry can reuse the uploads), then generate. */
  async function attempt() {
    setRetryWait(null);
    setFallback(null);
    setError(null);
    setIsLoading(true);
    const userKey = getUserKey();
    // Uploads made with a different key live in another Google project.
    if (kept.current && kept.current.userKey !== userKey) dropUploads();
    let advance: ReturnType<typeof setTimeout> | undefined;
    try {
      let refs = kept.current?.refs;
      if (!refs) {
        setLoadingMessage(LOADING_STEPS[0]);
        // Files go straight from the browser to Google; only references reach our API.
        refs = await uploadFiles(
          files.map((f) => f.file),
          (sent, total) => setUploadProgress({ sent, total }),
          userKey,
        );
        kept.current = { refs, userKey };
        setUploadProgress(null);
      }
      // The model call is one request with no progress events, so move to the
      // final step after a short wait rather than faking a percentage.
      setLoadingMessage(LOADING_STEPS[1]);
      advance = setTimeout(() => setLoadingMessage(LOADING_STEPS[2]), 5000);
      const kit = await generateKit(refs, userKey);

      // The server deleted the files after generating.
      kept.current = null;
      autoRetries.current = 0;
      const entry = saveKit(
        kit,
        files.map((f) => f.file.name),
      );
      setActiveId(entry.id);
      files.forEach((f) => f.previewUrl && URL.revokeObjectURL(f.previewUrl));
      setFiles([]);
    } catch (e) {
      const err = e instanceof ApiError ? e : null;

      if (err?.temporary) {
        // The server kept any uploaded files so the retry can reuse them.
        if (autoRetries.current < MAX_AUTO_RETRIES) {
          autoRetries.current += 1;
          const seconds = err.retryAfterSeconds ?? defaultBackoffSeconds(autoRetries.current);
          const start = Date.now();
          setNow(start);
          setRetryWait({
            deadline: start + seconds * 1000,
            totalSeconds: seconds,
            attempt: autoRetries.current,
          });
        } else {
          setFallback({ message: err.message, reason: "retries_exhausted" });
        }
      } else {
        // Any other failure: the server already deleted the files (or they
        // expired), so nothing is kept for a retry.
        kept.current = null;
        if (err?.code === "invalid_key" && userKey) {
          // The pasted key was rejected: forget it and ask again.
          setUserKey(null);
          setFallback({ message: err.message, reason: "key_rejected" });
        } else if (err?.code === "visitor_limit") {
          // Hourly allowance used up: waiting won't help soon, so offer the own-key route.
          setFallback({ message: err.message, reason: "visitor_limit" });
        } else {
          setError(e instanceof Error ? e.message : "Something went wrong.");
        }
      }
    } finally {
      clearTimeout(advance);
      setUploadProgress(null);
      setIsLoading(false);
    }
  }

  /** Fresh start from the Generate button. */
  function generate() {
    if (files.length === 0 || busy) return;
    autoRetries.current = 0;
    dropUploads();
    void attempt();
  }

  /** Stops waiting/retrying and cleans up. `quiet` skips the "cancelled" note. */
  function cancel(quiet = false) {
    setRetryWait(null);
    setFallback(null);
    autoRetries.current = 0;
    dropUploads();
    if (!quiet) {
      setError("Generation cancelled. Your files are still here; press Generate to try again.");
    }
  }

  /** Opening another kit while a retry is pending or the key panel is up ends that generation. */
  function showKit(id: string | null) {
    if (retryWait || fallback) cancel(true);
    setActiveId(id);
    setError(null);
  }

  // Dev-only fake 429 (see lib/dev-fake-429.ts).
  useEffect(() => initFake429FromUrl(), []);

  // Clean up kept uploads if the tab closes mid-retry.
  const dropRef = useRef(dropUploads);
  useEffect(() => {
    dropRef.current = dropUploads;
  });
  useEffect(() => {
    const onHide = () => dropRef.current({ keepalive: true });
    window.addEventListener("pagehide", onHide);
    return () => window.removeEventListener("pagehide", onHide);
  }, []);

  // Countdown: tick every 250ms, and retry when the deadline passes.
  const attemptRef = useRef(attempt);
  useEffect(() => {
    attemptRef.current = attempt;
  });
  useEffect(() => {
    if (!retryWait) return;
    const id = setInterval(() => {
      const t = Date.now();
      setNow(t);
      if (t >= retryWait.deadline) {
        clearInterval(id);
        void attemptRef.current();
      }
    }, 250);
    return () => clearInterval(id);
  }, [retryWait]);

  return (
    <>
      <Header
        activeId={activeId}
        onSelect={showKit}
        onNew={() => showKit(null)}
      />
      <main className="mx-auto grid w-full max-w-7xl flex-1 gap-6 px-4 py-6 sm:px-6 lg:grid-cols-[360px_1fr] lg:items-start">
        <aside className="lg:sticky lg:top-22">
          <UploadZone
            files={files}
            onFilesChange={(next) => {
              // Kept uploads no longer match the file list.
              dropUploads();
              setFiles(next);
            }}
            onGenerate={generate}
            loading={busy}
            loadingMessage={retryWait ? `Retrying in ${secondsLeft}s...` : loadingMessage}
            error={error}
          />
          {hasUserKey && (
            <p className="mt-3 flex items-center gap-2 rounded-lg border border-line bg-surface px-3 py-2 text-xs text-muted">
              <KeyRound className="size-3.5 shrink-0 text-accent" />
              <span className="flex-1">Using your own Gemini key (this tab only)</span>
              <button
                onClick={() => {
                  // Kept uploads belong to this key's Google project.
                  dropUploads();
                  setUserKey(null);
                }}
                disabled={busy}
                aria-label="Stop using your own key"
                className="rounded p-0.5 transition hover:bg-surface-2 hover:text-ink disabled:opacity-40"
              >
                <X className="size-3.5" />
              </button>
            </p>
          )}
          <ImportButton
            disabled={busy}
            onImported={showKit}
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
                      onClick={() => showKit(k.id)}
                      className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-sm transition hover:bg-surface-2 ${
                        k.id === activeId ? "bg-accent-soft text-ink" : "text-muted"
                      }`}
                    >
                      <span className="min-w-0 flex-1 truncate"><FormattedText text={k.kit.title} /></span>
                      <DueBadge count={dueCards(k.kit.flashcards, k.srs, today).length} />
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
          {retryWait ? (
            <RateLimitCountdown
              secondsLeft={secondsLeft}
              totalSeconds={retryWait.totalSeconds}
              attempt={retryWait.attempt}
              onRetryNow={() => void attempt()}
              onCancel={() => cancel()}
            />
          ) : fallback ? (
            <ApiKeyFallback
              message={fallback.message}
              reason={fallback.reason}
              usingOwnKey={hasUserKey}
              onUseKey={(key) => {
                // Kept uploads belong to the old key's project; attempt() would
                // also notice the key change, but drop them with the old key now.
                dropUploads();
                setUserKey(key);
                autoRetries.current = 0;
                void attempt();
              }}
              onTryAgain={() => {
                autoRetries.current = 0;
                void attempt();
              }}
              onUseSharedKey={() => {
                dropUploads();
                setUserKey(null);
                autoRetries.current = 0;
                void attempt();
              }}
              onCancel={() => cancel()}
            />
          ) : isLoading ? (
            <WorkspaceSkeleton message={loadingMessage} upload={uploadProgress} />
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
