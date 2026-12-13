"use client";

import { useEffect, useRef, useState } from "react";
import { BookOpen, CalendarCheck, FlaskConical, Gift, KeyRound, PenLine, X } from "lucide-react";
import {
  cleanFocus,
  MAX_PAGES,
  MAX_PASTE_CHARS,
  MAX_TEXT_CHARS,
  type DetailLevel,
  type KitStyle,
  type UploadedFileRef,
} from "@/lib/schema";
import { quizPercent, readHistory, saveKit, useHistory } from "@/lib/store";
import { LAUNCH_PARAMS, readLaunchParams } from "@/lib/launch-params";
import { useReminderSync } from "@/lib/reminders";
import { requestSignInPrompt } from "@/lib/sign-in-prompt";
import { AccountSession, SignInPrompt } from "./Account";
import { dueCards, useToday } from "@/lib/srs";
import {
  ApiError,
  discardUploads,
  generateKit,
  generateKitFromText,
  uploadFiles,
  type GeneratedKit,
  type KitSettings,
} from "@/lib/upload";
import { SAMPLE_KIT, SAMPLE_SOURCE } from "@/lib/sample-kit";
import { defaultBackoffSeconds, MAX_AUTO_RETRIES } from "@/lib/retry";
import { getUserKey, setUserKey, useHasUserKey } from "@/lib/user-key";
import { initFake429FromUrl } from "@/lib/dev-fake-429";
import { Header } from "./Header";
import { FormattedText } from "./FormattedText";
import { ApiKeyFallback, RateLimitCountdown, type FallbackReason } from "./RateLimitPanel";
import { InputCard, inputProblem, pageRange, type InputMode, type PendingFile } from "./InputCard";
import { LOADING_STEPS, Workspace, WorkspaceSkeleton, type TabId, type UploadProgress } from "./Workspace";
import { FeedbackButton } from "./FeedbackDialog";
import { SiteLinks } from "./InfoPage";
import { InstallButton, OfflineBanner } from "./AppShell";
import { TodayPanel } from "./TodayPanel";
import { MockExam } from "./MockExam";
import { examGroups } from "@/lib/exam-plan";
import { KitDraft } from "./KitDraft";
import type { KitPreview } from "@/lib/kit-preview";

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

/** Chromium's Launch Handler API (window.launchQueue), not yet in TypeScript's DOM types. */
type LaunchQueue = { setConsumer(consumer: (params: { targetURL?: string }) => void): void };

/** Shown when automatic retries are used up, or a pasted key is rejected. */
type Fallback = { message: string; reason: FallbackReason };

/** What the chosen files become: text for the free text models, or files for Gemini to read. */
type PreparedFiles =
  | { kind: "text"; text: string; names: string[] }
  | { kind: "files"; files: File[]; names: string[]; pages: number };

const isPdf = (f: PendingFile) => f.file.type === "application/pdf";

/** Name saved with the kit, with the page range when only part of a PDF was used. */
function sourceName(f: PendingFile) {
  if (!isPdf(f) || typeof f.pages !== "number") return f.file.name;
  const { from, to } = pageRange(f);
  return from === 1 && to === f.pages ? f.file.name : `${f.file.name} (pp. ${from}–${to})`;
}

/**
 * PDFs with a text layer are sent as text (cheaper, and the free text models
 * can read it). Images and scanned PDFs are uploaded for Gemini to read, with
 * PDFs cut down to the chosen pages first.
 */
async function prepareFiles(files: PendingFile[]): Promise<PreparedFiles> {
  const names = files.map(sourceName);
  const { extractPdfText, slicePdf } = await import("@/lib/pdf-client");
  if (files.every((f) => isPdf(f) && typeof f.pages === "number")) {
    const texts: string[] = [];
    for (const f of files) {
      const { from, to } = pageRange(f);
      const text = await extractPdfText(f.file, from, to).catch(() => null);
      if (text === null) break;
      texts.push(files.length > 1 ? `=== ${names[texts.length]} ===\n${text}` : text);
    }
    const joined = texts.join("\n\n");
    if (texts.length === files.length && joined.length <= MAX_TEXT_CHARS) {
      return { kind: "text", text: joined, names };
    }
  }
  const prepared = await Promise.all(
    files.map(async (f) => {
      if (!isPdf(f) || typeof f.pages !== "number") return f.file;
      const { from, to } = pageRange(f);
      return slicePdf(f.file, from, to).catch(() => f.file);
    }),
  );
  const pages = files.reduce((n, f) => {
    if (!isPdf(f) || typeof f.pages !== "number") return n + 1;
    const { from, to } = pageRange(f);
    return n + to - from + 1;
  }, 0);
  return { kind: "files", files: prepared, names, pages: Math.min(MAX_PAGES, pages) };
}

/** `accounts`: whether Google sign-in is set up on the server (decided when the page is built). */
export function StudyStudio({ accounts = false }: { accounts?: boolean }) {
  const history = useHistory();
  // Flashcard reminders, when on, follow the due cards as the student studies.
  useReminderSync(history);
  const today = useToday();
  const hasUserKey = useHasUserKey();
  const [files, setFiles] = useState<PendingFile[]>([]);
  const [mode, setMode] = useState<InputMode>("file");
  const [text, setText] = useState("");
  const [detail, setDetail] = useState<DetailLevel>("standard");
  /** The test whose mock exam is open (by its key), shown in place of Today's study. */
  const [mockKey, setMockKey] = useState<string | null>(null);
  const [styles, setStyles] = useState<KitStyle[]>([]);
  const [focus, setFocus] = useState("");
  const [activeId, setActiveId] = useState<string | null>(null);
  /** The tab a kit opens on; `n` changes on every open so the workspace starts fresh. */
  const [view, setView] = useState<{ tab: TabId; n: number }>({ tab: "summary", n: 0 });
  const [isLoading, setIsLoading] = useState(false);
  const [loadingMessage, setLoadingMessage] = useState<string>(LOADING_STEPS[0]);
  const [uploadProgress, setUploadProgress] = useState<UploadProgress | null>(null);
  /** The kit so far, while the server streams it. */
  const [preview, setPreview] = useState<KitPreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [retryWait, setRetryWait] = useState<RetryWait | null>(null);
  const [now, setNow] = useState(0);
  const [fallback, setFallback] = useState<Fallback | null>(null);

  /**
   * Files the server kept with Google after a temporary failure, reused by
   * retries, plus the key they were uploaded with (they belong to that key's
   * Google project).
   */
  const kept = useRef<{ refs: UploadedFileRef[]; userKey: string | null; names: string[]; pages: number } | null>(null);
  const autoRetries = useRef(0);

  const active = history.find((k) => k.id === activeId) ?? null;
  const mockGroup = mockKey ? (examGroups(history).find((g) => g.key === mockKey) ?? null) : null;
  const busy = isLoading || retryWait !== null;
  const landing = !active && !busy && !fallback;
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
    setPreview(null);
    setIsLoading(true);
    // On phones the form is hidden while generating, so bring the progress into view.
    if (window.matchMedia("(max-width: 1023px)").matches) window.scrollTo({ top: 0 });
    const userKey = getUserKey();
    // Uploads made with a different key live in another Google project.
    if (kept.current && kept.current.userKey !== userKey) dropUploads();
    let advance: ReturnType<typeof setTimeout> | undefined;
    // The model call is one request with no progress events, so move to the
    // final step after a short wait rather than faking a percentage.
    const generating = () => {
      setLoadingMessage(LOADING_STEPS[1]);
      advance = setTimeout(() => setLoadingMessage(LOADING_STEPS[2]), 5000);
    };
    const settings: KitSettings = { detailLevel: detail, styles, focus: cleanFocus(focus) };
    try {
      let result: GeneratedKit;
      let names: string[];
      if (mode === "text") {
        names = ["Pasted notes"];
        generating();
        result = await generateKitFromText(text.trim(), names, settings, userKey, setPreview);
      } else if (kept.current) {
        // A retry reuses the files the server kept with Google.
        names = kept.current.names;
        generating();
        result = await generateKit(kept.current.refs, kept.current.pages, settings, userKey, setPreview);
      } else {
        setLoadingMessage(LOADING_STEPS[0]);
        const prepared = await prepareFiles(files);
        names = prepared.names;
        if (prepared.kind === "text") {
          generating();
          result = await generateKitFromText(prepared.text, names, settings, userKey, setPreview);
        } else {
          // Files go straight from the browser to Google; only references reach our API.
          const refs = await uploadFiles(
            prepared.files,
            (sent, total) => setUploadProgress({ sent, total }),
            userKey,
          );
          kept.current = { refs, userKey, names, pages: prepared.pages };
          setUploadProgress(null);
          generating();
          result = await generateKit(refs, prepared.pages, settings, userKey, setPreview);
        }
      }

      // The server deleted any uploaded files after generating.
      kept.current = null;
      autoRetries.current = 0;
      const entry = saveKit(result.kit, names);
      // A second kit is when signing in (to keep them all on every device) starts to matter.
      // The sample kit doesn't count: this is the student's second kit of their own.
      if (readHistory().filter((k) => !k.sourceNames.includes(SAMPLE_SOURCE)).length >= 2) requestSignInPrompt("second-kit");
      setActiveId(entry.id);
      setView((v) => ({ tab: "summary", n: v.n + 1 }));
      // A focus belongs to the notes it was for; styles are a preference, so they stay.
      setFocus("");
      if (mode === "text") {
        setText("");
      } else {
        files.forEach((f) => f.previewUrl && URL.revokeObjectURL(f.previewUrl));
        setFiles([]);
      }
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
      setPreview(null);
      setIsLoading(false);
    }
  }

  /** Fresh start from the Generate button. */
  function generate() {
    if (inputProblem(mode, files, text) !== null || busy) return;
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
      setError(
        `Generation cancelled. Your ${mode === "text" ? "text is" : "files are"} still here; press Generate to try again.`,
      );
    }
  }

  /** Opens the built-in sample kit, adding it to the history the first time. */
  function trySample() {
    // Read storage directly: on a ?sample launch this runs before `history` has loaded.
    const existing = readHistory().find((k) => k.sourceNames[0] === SAMPLE_SOURCE);
    showKit(existing ? existing.id : saveKit(SAMPLE_KIT, [SAMPLE_SOURCE]).id);
  }

  /** Opening another kit while a retry is pending or the key panel is up ends that generation. */
  function showKit(id: string | null, tab: TabId = "summary") {
    if (retryWait || fallback) cancel(true);
    setMockKey(null);
    setActiveId(id);
    setView((v) => ({ tab, n: v.n + 1 }));
    window.scrollTo({ top: 0 });
    setError(null);
  }

  // Dev-only fake 429 (see lib/dev-fake-429.ts).
  useEffect(() => initFake429FromUrl(), []);

  // Launch links: ?open=<id> from a shared kit, ?review=<id> from a flashcard reminder, ?sample
  // from the app shortcut, and text shared to the installed app (see lib/launch-params.ts).
  const trySampleRef = useRef(trySample);
  const showKitRef = useRef(showKit);
  useEffect(() => {
    trySampleRef.current = trySample;
    showKitRef.current = showKit;
  });
  useEffect(() => {
    function applyLaunch(href: string) {
      const launch = readLaunchParams(new URL(href).searchParams, MAX_PASTE_CHARS);
      if (launch?.kind === "open") setActiveId(launch.id);
      else if (launch?.kind === "review") showKitRef.current(launch.id, "flashcards");
      else if (launch?.kind === "sample") trySampleRef.current();
      else if (launch?.kind === "shared") {
        setMode("text");
        setText(launch.text);
      }
    }

    const url = new URL(window.location.href);
    if (LAUNCH_PARAMS.some((name) => url.searchParams.has(name))) {
      applyLaunch(url.href);
      for (const name of LAUNCH_PARAMS) url.searchParams.delete(name);
      window.history.replaceState(null, "", url);
    }

    // The manifest's launch_handler focuses an open window instead of reloading it, so a
    // shortcut or share into an open app arrives here (Chromium's Launch Handler API).
    const launchQueue = (window as { launchQueue?: LaunchQueue }).launchQueue;
    launchQueue?.setConsumer((params) => {
      if (params.targetURL) applyLaunch(params.targetURL);
    });

    // Tapping a reminder while StudyForge is open: the service worker focuses this window and
    // passes the reminder's link along.
    const onWorkerMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; url?: string } | null;
      if (data?.type === "launch" && typeof data.url === "string") applyLaunch(data.url);
    };
    navigator.serviceWorker?.addEventListener("message", onWorkerMessage);
    return () => navigator.serviceWorker?.removeEventListener("message", onWorkerMessage);
  }, []);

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
        importDisabled={busy}
        accounts={accounts}
      />
      <OfflineBanner />
      <AccountSession enabled={accounts} history={history} />
      <SignInPrompt enabled={accounts} />
      {landing && <Hero onTrySample={trySample} />}
      <main
        className={`mx-auto grid w-full max-w-7xl flex-1 grid-cols-1 gap-6 px-4 sm:px-6 lg:grid-cols-[360px_1fr] lg:items-start ${
          landing ? "pt-2 pb-6" : "py-6"
        } print:block print:max-w-none print:p-0`}
      >
        {/* On phones the form would push the kit below the fold: show it only on the home screen. */}
        <aside className={`lg:sticky lg:top-22 print:hidden ${landing ? "" : "max-lg:hidden"}`}>
          <InputCard
            mode={mode}
            onModeChange={setMode}
            files={files}
            onFilesChange={(next) => {
              // Kept uploads no longer match the chosen files or pages.
              const changed =
                next.length !== files.length ||
                next.some((f, i) => f.id !== files[i]?.id || f.from !== files[i].from || f.to !== files[i].to);
              if (changed) dropUploads();
              setFiles(next);
            }}
            text={text}
            onTextChange={setText}
            detail={detail}
            onDetailChange={setDetail}
            styles={styles}
            onStylesChange={setStyles}
            focus={focus}
            onFocusChange={setFocus}
            onGenerate={generate}
            loading={busy}
            loadingMessage={
              retryWait ? `Retrying in ${secondsLeft}s...` : preview ? "Writing your study kit..." : loadingMessage
            }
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
                      <DueBadge count={dueCards(k.kit.flashcards, k.srs, today, k.exam?.date).length} />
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

        {/* Returning students on phones see what's due before the form. */}
        <div className={`min-w-0 ${landing && history.length > 0 ? "max-lg:order-first" : ""}`}>
          {retryWait ? (
            <RateLimitCountdown
              secondsLeft={secondsLeft}
              keptLabel={mode === "text" ? "your notes are saved here" : "your files are already uploaded"}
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
              onTrySample={() => {
                cancel(true);
                trySample();
              }}
            />
          ) : isLoading && preview ? (
            <KitDraft preview={preview} />
          ) : isLoading ? (
            <WorkspaceSkeleton message={loadingMessage} upload={uploadProgress} />
          ) : active ? (
            <Workspace key={`${active.id}:${view.n}`} saved={active} initialTab={view.tab} />
          ) : mockGroup ? (
            <MockExam key={mockGroup.key} group={mockGroup} onClose={() => setMockKey(null)} />
          ) : history.length > 0 ? (
            <TodayPanel
              history={history}
              onOpen={showKit}
              onMock={(key) => {
                setMockKey(key);
                window.scrollTo({ top: 0 });
              }}
              onTrySample={trySample}
            />
          ) : (
            <EmptyState onTrySample={trySample} />
          )}
        </div>
      </main>
      <footer className="mx-auto w-full max-w-7xl px-4 pt-4 pb-2 text-center text-sm text-muted sm:px-6 print:hidden">
        <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
          {/* A div, not a span: the feedback <dialog> can't sit inside phrasing content. */}
          <div>
            Got an idea or found a bug? <FeedbackButton />
          </div>
          <InstallButton />
        </div>
      </footer>
      <SiteLinks />
    </>
  );
}

/** Headline and value prop, above the input card on the landing screen. */
function Hero({ onTrySample }: { onTrySample: () => void }) {
  return (
    <section aria-labelledby="hero-title" className="mx-auto w-full max-w-7xl px-4 pt-8 pb-4 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-2xl">
          <h1 id="hero-title" className="text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
            Turn your notes into a plan to pass your test
          </h1>
          <p className="mt-2 text-base leading-7 text-muted">
            Upload a PDF, a photo of your notes or pasted text. Get a summary, flashcards and practice
            exams in about a minute, plus a day-by-day plan up to your test. Free.
          </p>
        </div>
        <button
          onClick={onTrySample}
          className="flex items-center gap-2 rounded-xl border border-accent/40 bg-accent-soft px-4 py-2.5 text-sm font-medium text-ink transition hover:border-accent"
        >
          <FlaskConical className="size-4 text-accent" /> Try Sample Kit
        </button>
      </div>
    </section>
  );
}

/**
 * Why StudyForge, for a first visit (returning students see Today's study here). Every reason
 * must stay true of the app: no invented testimonials or claims about other apps.
 */
function EmptyState({ onTrySample }: { onTrySample: () => void }) {
  const features = [
    {
      icon: CalendarCheck,
      title: "Ready by test day",
      text: "Add your test date for a daily plan, a final review and mock exams across all your topics.",
    },
    {
      icon: BookOpen,
      title: "Made from your notes",
      text: "Every card and question comes from your slides, PDFs or notes, so you practise what your class covered.",
    },
    { icon: PenLine, title: "Handwriting works", text: "Snap a photo of your exercise book and it reads your writing." },
    {
      icon: Gift,
      title: "Free, no sign-up",
      text: "Kits are saved in your browser. Sign in only if you want them on your other devices.",
    },
  ];
  return (
    <section
      aria-labelledby="why-title"
      className="flex min-h-[26rem] flex-col items-center justify-center rounded-2xl border border-dashed border-line bg-surface/50 p-6 text-center sm:p-8"
    >
      <h2 id="why-title" className="text-xs font-semibold tracking-wider text-muted uppercase">
        Why StudyForge
      </h2>
      <blockquote className="mt-3 max-w-xl text-xl leading-8 font-semibold tracking-tight text-balance sm:text-2xl sm:leading-9">
        Making flashcards is easy. Knowing what to study tonight is the hard part.{" "}
        <span className="block text-accent">StudyForge plans it for you, every day until your test.</span>
      </blockquote>
      <div className="mt-6 grid w-full max-w-2xl gap-3 sm:grid-cols-2">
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
      <button
        onClick={onTrySample}
        className="mt-4 px-2 py-2.5 text-sm text-accent underline underline-offset-4 hover:opacity-80"
      >
        Not ready to upload? Explore the sample kit
      </button>
    </section>
  );
}
