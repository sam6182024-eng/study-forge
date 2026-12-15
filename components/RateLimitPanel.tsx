"use client";

import { useState } from "react";
import { CircleAlert, ExternalLink, FlaskConical, KeyRound, LogIn, RotateCw, Timer, X } from "lucide-react";
import { LOCALE } from "@/lib/locale";
import { looksLikeApiKey, MAX_AUTO_RETRIES } from "@/lib/retry";

const PRIMARY =
  "flex items-center gap-2 rounded-lg bg-accent px-4 py-2.5 text-sm font-medium text-accent-ink transition hover:opacity-90 disabled:opacity-40";
const SECONDARY =
  "flex items-center gap-2 rounded-lg border border-line bg-surface px-4 py-2.5 text-sm transition hover:bg-surface-2";

/** Live countdown shown while waiting to retry after a 429/503. */
export function RateLimitCountdown({
  secondsLeft,
  totalSeconds,
  attempt,
  keptLabel,
  onRetryNow,
  onCancel,
}: {
  secondsLeft: number;
  totalSeconds: number;
  attempt: number;
  keptLabel: string;
  onRetryNow: () => void;
  onCancel: () => void;
}) {
  const remaining = totalSeconds > 0 ? Math.max(0, secondsLeft / totalSeconds) : 0;

  return (
    <section className="rounded-2xl border border-warn/30 bg-surface p-6 sm:p-8" aria-live="polite">
      <div className="flex flex-col items-center text-center">
        <span className="relative grid size-12 place-items-center">
          <span className="absolute inset-0 animate-ping rounded-full bg-warn/20 [animation-duration:2s]" />
          <span className="absolute inset-1 rounded-full bg-warn-soft" />
          <Timer className="relative size-6 text-warn" />
        </span>
        <p className="mt-4 font-medium">
          The free AI services are busy. Retrying automatically in <span className="tabular-nums">{secondsLeft}</span>
          s...
        </p>
        <p className="mt-1 text-xs text-muted">
          Automatic retry {attempt} of {MAX_AUTO_RETRIES} · {keptLabel}
        </p>

        <div
          className="mt-5 h-1.5 w-full max-w-sm overflow-hidden rounded-full bg-surface-2"
          role="progressbar"
          aria-label="Time until retry"
          aria-valuemin={0}
          aria-valuemax={totalSeconds}
          aria-valuenow={secondsLeft}
        >
          <div
            className="h-full rounded-full bg-warn transition-[width] duration-1000 ease-linear"
            style={{ width: `${remaining * 100}%` }}
          />
        </div>

        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button onClick={onRetryNow} className={PRIMARY}>
            <RotateCw className="size-4" /> Retry Now
          </button>
          <button onClick={onCancel} className={SECONDARY}>
            <X className="size-4" /> Cancel
          </button>
        </div>
      </div>
    </section>
  );
}

export type FallbackReason = "retries_exhausted" | "key_rejected" | "visitor_limit" | "network_limit" | "daily_budget";

/** "at 8:00 am" or "tomorrow at 8:00 am", in the student's own time zone (always English, see lib/locale.ts). */
export function resetTimeText(resetAt: number, now = Date.now()) {
  const time = new Date(resetAt).toLocaleTimeString(LOCALE, {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
  return new Date(resetAt).toDateString() === new Date(now).toDateString() ? `at ${time}` : `tomorrow at ${time}`;
}

/** Offers the own-key route: after retries run out, a key is rejected, or the hourly limit is hit. */
export function ApiKeyFallback({
  message,
  reason,
  usingOwnKey,
  onUseKey,
  onTryAgain,
  onUseSharedKey,
  onCancel,
  onTrySample,
  onSignIn,
  resetAt,
}: {
  message: string;
  reason: FallbackReason;
  /** daily_budget: when new kits are possible again. */
  resetAt?: number;
  /** network_limit: opens signing in, which gives the student their own allowance. */
  onSignIn?: () => void;
  usingOwnKey: boolean;
  onUseKey: (key: string) => void;
  onTryAgain: () => void;
  onUseSharedKey: () => void;
  onCancel: () => void;
  onTrySample: () => void;
}) {
  const [value, setValue] = useState("");
  const trimmed = value.trim();
  const valid = looksLikeApiKey(trimmed);
  const keyRejected = reason === "key_rejected";
  // Waiting or signing in is the realistic way forward here; a key is for the few who have one.
  const collapsedKey = reason === "network_limit" || reason === "daily_budget";

  const keyForm = (
    <form
      className={collapsedKey ? "mt-4" : "mt-6"}
      onSubmit={(e) => {
        e.preventDefault();
        if (valid) onUseKey(trimmed);
      }}
    >
      <label htmlFor="user-gemini-key" className="text-sm font-medium">
        Your Gemini API key
      </label>
      <div className="mt-2 flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <KeyRound className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
          <input
            id="user-gemini-key"
            type="password"
            autoComplete="off"
            spellCheck={false}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder="Paste your key"
            className="w-full rounded-lg border border-line bg-bg/60 py-2.5 pr-3 pl-9 font-mono text-sm outline-none focus:border-accent focus:ring-2 focus:ring-accent/30"
          />
        </div>
        <button type="submit" disabled={!valid} className={PRIMARY}>
          Use my key & retry
        </button>
      </div>
      {trimmed && !valid && <p className="mt-1.5 text-xs text-bad">That doesn&apos;t look like a Gemini API key.</p>}
      <p className="mt-2 text-xs leading-5 text-muted">
        Get a free key at{" "}
        <a
          href="https://aistudio.google.com/apikey"
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-0.5 text-accent underline underline-offset-2"
        >
          Google AI Studio <ExternalLink className="size-3" />
        </a>
        . It stays in this browser tab only and is cleared when you close it. It is sent to this StudyForge server with
        your requests and passed on to Google, never stored.
      </p>
    </form>
  );

  return (
    <section className="rounded-2xl border border-line bg-surface p-6 sm:p-8">
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-warn-soft text-warn">
          <CircleAlert className="size-5" />
        </span>
        <div className="min-w-0">
          <h2 className="font-semibold">
            {keyRejected
              ? "That API key didn't work"
              : reason === "visitor_limit"
                ? "Hourly limit reached"
                : reason === "network_limit"
                  ? "Your network has reached its hourly limit"
                  : reason === "daily_budget"
                    ? "StudyForge is full for today"
                    : "The free AI services are all busy"}
          </h2>
          <p className="mt-1 text-sm leading-6 text-muted">
            {keyRejected
              ? `${message} Check it and paste it again, or go back to StudyForge's key.`
              : reason === "network_limit"
                ? message
                : reason === "daily_budget"
                  ? `${message} New kits are back ${resetAt ? resetTimeText(resetAt) : "tomorrow"}. Your notes are still here.`
                  : reason === "visitor_limit"
                    ? `${message} With your own free key there's no hourly limit here.`
                    : usingOwnKey
                      ? `${message} StudyForge retried ${MAX_AUTO_RETRIES} times automatically and your own key is still at Google's limit. Wait a minute and try again, or paste a different key.`
                      : `StudyForge tried every free AI service ${MAX_AUTO_RETRIES} more times and they're still busy. This usually clears within a few minutes, and your notes are still here: press Try again shortly. Explore the sample kit meanwhile, or paste your own free Gemini API key to skip the queue.`}
          </p>
        </div>
      </div>

      {collapsedKey ? (
        <details className="mt-6 text-sm">
          <summary className="cursor-pointer text-muted hover:text-ink">Have your own Gemini API key?</summary>
          {keyForm}
        </details>
      ) : (
        keyForm
      )}

      <div className="mt-6 flex flex-wrap gap-2 border-t border-line pt-5">
        {reason === "network_limit" && onSignIn && (
          <button onClick={onSignIn} className={PRIMARY}>
            <LogIn className="size-4" /> Sign in
          </button>
        )}
        {reason === "retries_exhausted" && (
          <button onClick={onTryAgain} className={SECONDARY}>
            <RotateCw className="size-4" /> Try again
          </button>
        )}
        {reason !== "key_rejected" && (
          <button onClick={onTrySample} className={SECONDARY}>
            <FlaskConical className="size-4" /> Explore the sample kit
          </button>
        )}
        {(usingOwnKey || keyRejected) && (
          <button onClick={onUseSharedKey} className={SECONDARY}>
            Use StudyForge&apos;s key instead
          </button>
        )}
        <button onClick={onCancel} className={SECONDARY}>
          <X className="size-4" /> Cancel
        </button>
      </div>
    </section>
  );
}
