"use client";

import { useEffect, useRef, useState } from "react";
import { KeyRound, X } from "lucide-react";
import {
  cleanFocus,
  MAX_PAGES,
  MAX_PASTE_CHARS,
  MAX_TEXT_CHARS,
  type DetailLevel,
  type KitStyle,
  type UploadedFileRef,
} from "@/lib/schema";
import { exportKitJson } from "@/lib/export";
import { KitLimitError, MAX_HISTORY, onStorageFull, quizPercent, readHistory, saveKit, useHistory } from "@/lib/store";
import { LAUNCH_PARAMS, readLaunchParams } from "@/lib/launch-params";
import { useReminderSync } from "@/lib/reminders";
import { requestSignInPrompt } from "@/lib/sign-in-prompt";
import { AccountSession, SignInDialog, SignInPrompt } from "./Account";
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
import { chosenText, InputCard, inputProblem, isOffice, pageRange, selectedPages, type InputMode, type PendingFile } from "./InputCard";
import { HeroCopy, LandingSections, StickyCta } from "./Landing";
import { showToast } from "./Toast";
import { LOADING_STEPS, Workspace, WorkspaceSkeleton, type TabId, type UploadProgress } from "./Workspace";
import { FeedbackButton } from "./FeedbackDialog";
import { RatingPrompt } from "./RatingPrompt";
import { SiteFooter } from "./InfoPage";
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
type Fallback = { message: string; reason: FallbackReason; resetAt?: number };

/** Pasted notes kept across signing in from the network-limit panel (Google sends the student back here). */
const PENDING_NOTES_KEY = "studyforge:pending-notes";

/** What the chosen files become: text for the free text models, or files for Gemini to read. */
type PreparedFiles =
  | { kind: "text"; text: string; names: string[] }
  | { kind: "files"; files: File[]; names: string[]; pages: number };

const isPdf = (f: PendingFile) => f.file.type === "application/pdf";

/** Name saved with the kit, with the page or slide range when only part of a file was used. */
function sourceName(f: PendingFile) {
  if (isOffice(f)) {
    const { from, to } = pageRange(f);
    return from === 1 && to === f.pages ? f.file.name : `${f.file.name} (slides ${from}–${to})`;
  }
  if (!isPdf(f) || typeof f.pages !== "number") return f.file.name;
  const { from, to } = pageRange(f);
  return from === 1 && to === f.pages ? f.file.name : `${f.file.name} (pp. ${from}–${to})`;
}

/**
 * PDFs with a text layer are sent as text (cheaper, and the free text models
 * can read it), and so are Word and PowerPoint files. Images and scanned PDFs are uploaded for Gemini to read, with
 * PDFs cut down to the chosen pages first; Word or slide text beside them goes along as a text file.
 */
async function prepareFiles(files: PendingFile[]): Promise<PreparedFiles> {
  const names = files.map(sourceName);
  const { extractPdfText, slicePdf } = await import("@/lib/pdf-client");
  if (files.every((f) => isOffice(f) || (isPdf(f) && typeof f.pages === "number"))) {
    const texts: string[] = [];
    for (const f of files) {
      const { from, to } = pageRange(f);
      const text = isOffice(f) ? chosenText(f) : await extractPdfText(f.file, from, to).catch(() => null);
      if (text === null) break;
      texts.push(files.length > 1 ? `=== ${names[texts.length]} ===\n${text}` : text);
    }
    const joined = texts.join("\n\n");
    const readable = texts.length === files.length;
    if (readable && joined.length <= MAX_TEXT_CHARS) return { kind: "text", text: joined, names };
    // Gemini can read these pages itself, but only as many as any other pictures.
    const chosen = selectedPages(files);
    if (chosen > MAX_PAGES) {
      throw new Error(
        readable
          ? `These pages have too much text for one kit. Choose about ${Math.floor((chosen * MAX_TEXT_CHARS) / joined.length)} pages, then press Create again.`
          : `Some of these pages are scans, which take longer to read. Choose up to ${MAX_PAGES} pages, then press Create again.`,
      );
    }
  }
  const prepared = await Promise.all(
    files.map(async (f) => {
      if (isOffice(f)) return new File([chosenText(f)], `${f.file.name}.txt`, { type: "text/plain" });
      if (!isPdf(f) || typeof f.pages !== "number") return f.file;
      const { from, to } = pageRange(f);
      return slicePdf(f.file, from, to).catch(() => f.file);
    }),
  );
  const pages = files.reduce((n, f) => {
    // About a page for every 3,000 characters.
    if (isOffice(f)) return n + Math.ceil(chosenText(f).length / 3_000);
    if (!isPdf(f) || typeof f.pages !== "number") return n + 1;
    const { from, to } = pageRange(f);
    return n + to - from + 1;
  }, 0);
  return { kind: "files", files: prepared, names, pages: Math.min(MAX_PAGES, pages) };
}

/**
 * What to tell the student when making a kit fails. Our API's own messages are already written
 * for students; the browser's network errors ("Failed to fetch", "Load failed") are not.
 */
function friendlyError(e: unknown, mode: InputMode) {
  const kept = `Your ${mode === "text" ? "text is" : "files are"} still here.`;
  if (e instanceof ApiError) {
    return /^Request failed \(\d+\)\.$/.test(e.message)
      ? `Something went wrong on our side. ${kept} Try again in a moment.`
      : e.message;
  }
  if (e instanceof TypeError || (typeof navigator !== "undefined" && !navigator.onLine)) {
    return `We couldn't reach StudyForge. Check your internet connection, then try again. ${kept}`;
  }
  return e instanceof Error && e.message ? e.message : `Something went wrong. ${kept} Try again in a moment.`;
}

/**
 * `accounts`: whether Google sign-in is set up on the server (decided when the page is built).
 * `kitsPerHour`: the hourly kit allowance, quoted in the FAQ.
 */
export function StudyStudio({ accounts = false, kitsPerHour = 6 }: { accounts?: boolean; kitsPerHour?: number }) {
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
  // The kit just made here: its page opens with a "what next" card instead of a toast.
  const [freshId, setFreshId] = useState<string | null>(null);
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
  const [signingIn, setSigningIn] = useState(false);
  /** On the first-visit page: none of its Create buttons (hero, upload card, closing section) is on screen. */
  const [ctaOffScreen, setCtaOffScreen] = useState(false);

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
  // Until a student has made a kit of their own (the sample doesn't count), home is the
  // first-visit page: what StudyForge is, around the upload card.
  const firstVisit = landing && !mockGroup && !history.some((k) => !k.sourceNames.includes(SAMPLE_SOURCE));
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
    // The progress shows at the top: on phones the form is hidden while generating, and the
    // first-visit page gives way to the studio layout, so bring it into view.
    window.scrollTo({ top: 0 });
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
          // The pages' own text is here, so look up where each answer comes from.
          const { addPageRefs } = await import("@/lib/page-refs");
          result = { ...result, kit: addPageRefs(result.kit, prepared.text, names) };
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
      let entry: ReturnType<typeof saveKit>;
      try {
        entry = saveKit(result.kit, names, { unchecked: result.unchecked });
      } catch (saveError) {
        // No room to keep it: hand the student the kit as a file rather than lose it.
        exportKitJson(result.kit);
        setError(
          `${saveError instanceof Error ? saveError.message : "Couldn't save the kit in this browser."} Your new kit was downloaded as a backup file, so it isn't lost: add it back with Open a backup, in History.`,
        );
        return;
      }
      // Said on the kit itself, with a first step (see NextStepCard in Workspace), so nothing covers the kit.
      setFreshId(entry.id);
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
        } else if (err?.code === "network_limit") {
          // The whole network's ceiling: signing in gives this student their own allowance.
          setFallback({ message: err.message, reason: "network_limit" });
        } else if (err?.code === "daily_budget") {
          setFallback({
            message: err.message,
            reason: "daily_budget",
            resetAt: Date.now() + (err.retryAfterSeconds ?? 6 * 3600) * 1000,
          });
        } else {
          setError(friendlyError(e, mode));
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
    // At the kit limit, say so now rather than after spending a kit on it.
    if (readHistory().length >= MAX_HISTORY) return setError(new KitLimitError().message);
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
        `Stopped. Your ${mode === "text" ? "text is" : "files are"} still here, so you can try again whenever you like.`,
      );
    }
  }

  /** Opens the built-in sample kit, adding it to the history the first time. */
  function trySample() {
    // Read storage directly: on a ?sample launch this runs before `history` has loaded.
    const existing = readHistory().find((k) => k.sourceNames[0] === SAMPLE_SOURCE);
    try {
      showKit(existing ? existing.id : saveKit(SAMPLE_KIT, [SAMPLE_SOURCE]).id);
    } catch (e) {
      showToast(e instanceof Error ? e.message : "Couldn't open the sample kit.", "bad");
    }
  }

  /** The "Create" buttons outside the upload card: bring the card into view and point at it. */
  function focusCreate() {
    const card = document.getElementById("create");
    if (!card) return;
    // Smooth unless the student prefers reduced motion (see html in globals.css).
    card.scrollIntoView({ block: "start" });
    card.classList.remove("call-out");
    void card.offsetWidth; // restart the animation
    card.classList.add("call-out");
    const target = card.querySelector<HTMLElement>("[data-create-focus]");
    target?.focus({ preventScroll: true });
    // Nothing chosen yet: go straight to choosing the notes.
    if (target?.hasAttribute("data-create-open")) target.click();
  }

  /** From the sample kit's banner: back to the home page and its upload card. */
  function startOwnKit() {
    showKit(null);
    // After the home page has rendered (two frames), while the click still counts as the student's.
    requestAnimationFrame(() => requestAnimationFrame(focusCreate));
  }

  /** Opening another kit while a retry is pending or the key panel is up ends that generation. */
  function showKit(id: string | null, tab: TabId = "summary") {
    if (retryWait || fallback) cancel(true);
    setMockKey(null);
    setFreshId(null);
    setActiveId(id);
    setView((v) => ({ tab, n: v.n + 1 }));
    window.scrollTo({ top: 0 });
    setError(null);
  }

  // Back from signing in on the network-limit panel: put the pasted notes back.
  useEffect(() => {
    let notes: string | null = null;
    try {
      notes = sessionStorage.getItem(PENDING_NOTES_KEY);
      sessionStorage.removeItem(PENDING_NOTES_KEY);
    } catch {}
    if (!notes) return;
    const restored = notes;
    queueMicrotask(() => {
      setMode("text");
      setText(restored);
    });
  }, []);

  // The header's Create button (wide screens) and the bottom bar (phones, tablets) only appear
  // once the page's own Create buttons have scrolled away, so there's never more than one.
  useEffect(() => {
    if (!firstVisit) return;
    const visible = new Set<Element>();
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) visible.add(entry.target);
        else visible.delete(entry.target);
      }
      setCtaOffScreen(visible.size === 0);
    });
    document.querySelectorAll("[data-cta]").forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [firstVisit]);

  // Progress that couldn't be saved (the browser is out of room) is never silent.
  useEffect(
    () =>
      onStorageFull(() =>
        showToast(
          "Your browser has no room left for StudyForge, so your latest change wasn't saved. Delete a few kits you no longer need in History.",
          "bad",
        ),
      ),
    [],
  );

  // Dev-only fake 429 (see lib/dev-fake-429.ts).
  useEffect(() => initFake429FromUrl(), []);

  // A returning student's page was hidden before first paint (see app/layout.tsx) until their
  // kits are read. By the next frame the saved kits are on screen, so show the page.
  useEffect(() => {
    const frame = requestAnimationFrame(() => document.documentElement.removeAttribute("data-kits"));
    return () => cancelAnimationFrame(frame);
  }, []);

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

  const inputCard = (
    <InputCard
      mode={mode}
      onModeChange={setMode}
      files={files}
      onFilesChange={(next) => {
        // Kept uploads no longer match the chosen files or pages.
        const changed =
          next.length !== files.length ||
          next.some((f, i) => f.id !== files[i]?.id || f.from !== files[i].from || f.to !== files[i].to);
        if (changed) {
          dropUploads();
          // It was about the files as they were.
          setError(null);
        }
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
  );

  const ownKeyNote = hasUserKey && (
    <p className="mt-3 flex items-center gap-2 rounded-xl border border-line bg-surface px-3 py-2 text-xs text-muted">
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
        className="grid size-8 place-items-center rounded-lg transition hover:bg-surface-2 hover:text-ink disabled:opacity-40"
      >
        <X className="size-3.5" />
      </button>
    </p>
  );

  return (
    <>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-surface focus:px-4 focus:py-2 focus:text-sm focus:shadow-pop"
      >
        Skip to content
      </a>
      <Header
        activeId={activeId}
        onSelect={showKit}
        onNew={() => showKit(null)}
        onCreate={focusCreate}
        firstVisit={firstVisit}
        showCreate={firstVisit && ctaOffScreen}
        importDisabled={busy}
        accounts={accounts}
      />
      <OfflineBanner />
      <AccountSession enabled={accounts} history={history} />
      <SignInPrompt enabled={accounts} />
      <RatingPrompt />
      <SignInDialog open={signingIn} onClose={() => setSigningIn(false)} />
      {firstVisit ? (
        <main id="main" className="first-visit-only flex-1">
          <section
            aria-labelledby="hero-title"
            className="mx-auto grid w-full max-w-7xl gap-10 px-4 pt-10 pb-20 sm:px-6 sm:pt-14 lg:grid-cols-[minmax(0,1fr)_minmax(0,440px)] lg:items-center lg:gap-16 lg:pt-20 lg:pb-28"
          >
            <HeroCopy onCreate={focusCreate} onSample={trySample} />
            <div className="min-w-0">
              {inputCard}
              {ownKeyNote}
            </div>
          </section>
          <LandingSections onCreate={focusCreate} onSample={trySample} kitsPerHour={kitsPerHour} />
        </main>
      ) : (
        <main id="main" className="mx-auto grid w-full max-w-7xl flex-1 grid-cols-1 gap-6 px-4 py-6 sm:px-6 lg:grid-cols-[360px_1fr] lg:items-start print:block print:max-w-none print:p-0">
          {/* On phones the form would push the kit below the fold: show it only on the home screen. */}
          <aside className={`lg:sticky lg:top-22 print:hidden ${landing ? "" : "max-lg:hidden"}`}>
            {inputCard}
            {ownKeyNote}
            {history.length > 0 && (
              <nav aria-labelledby="recent-title" className="mt-4 hidden rounded-2xl border border-line bg-surface p-4 shadow-card lg:block">
                <h2 id="recent-title" className="px-1 text-xs font-semibold tracking-wider text-muted uppercase">
                  Recent kits
                </h2>
                <ul className="mt-2 space-y-0.5">
                  {history.slice(0, 6).map((k) => (
                    <li key={k.id}>
                      <button
                        onClick={() => showKit(k.id)}
                        aria-current={k.id === activeId ? "page" : undefined}
                        className={`flex min-h-9 w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-start text-sm transition hover:bg-surface-2 ${
                          k.id === activeId ? "bg-accent-soft font-medium text-ink" : "text-muted"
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
              </nav>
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
                resetAt={fallback.resetAt}
                onSignIn={() => {
                  if (mode === "text" && text.trim()) {
                    try {
                      sessionStorage.setItem(PENDING_NOTES_KEY, text);
                    } catch {}
                  }
                  setSigningIn(true);
                }}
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
              <Workspace
                key={`${active.id}:${view.n}`}
                saved={active}
                initialTab={view.tab}
                onCreate={startOwnKit}
                fresh={freshId === active.id}
                onFreshDone={() => setFreshId(null)}
              />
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
            ) : null}
          </div>
        </main>
      )}
      <SiteFooter>
        {/* A div, not a span: the feedback <dialog> can't sit inside phrasing content. */}
        <div>
          Got an idea or found a bug? <FeedbackButton />
        </div>
        <InstallButton />
      </SiteFooter>
      {firstVisit && <StickyCta show={ctaOffScreen} onCreate={focusCreate} />}
    </>
  );
}
