"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { useFormStatus } from "react-dom";
import { LoaderCircle, LogIn } from "lucide-react";
import { refreshAccount, SIGNED_IN_PARAM, signInWithGoogle } from "@/lib/account";
import { LOCALE } from "@/lib/locale";

const noSubscribe = () => () => {};

/** A date in the admin's own time zone (UTC while the page is first drawn on the server). */
export function LocalTime({ iso, dateOnly = false }: { iso: string; dateOnly?: boolean }) {
  const text = useSyncExternalStore(
    noSubscribe,
    () =>
      new Date(iso).toLocaleString(LOCALE, dateOnly ? { dateStyle: "medium" } : { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true }),
    () => (dateOnly ? iso.slice(0, 10) : `${iso.slice(0, 16).replace("T", " ")} UTC`),
  );
  return <time dateTime={iso}>{text}</time>;
}

const base =
  "inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg px-3 text-sm font-medium transition disabled:opacity-50";
const tones = {
  plain: "border border-line bg-surface hover:bg-surface-2",
  primary: "bg-accent text-accent-ink hover:opacity-90",
  danger: "border border-bad/40 text-bad hover:bg-bad/10",
};

/** A form's submit button that shows it's working. */
export function SubmitButton({
  children,
  tone = "plain",
  label,
}: {
  children: React.ReactNode;
  tone?: keyof typeof tones;
  label?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} aria-label={label} className={`${base} ${tones[tone]}`}>
      {pending && <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />}
      {children}
    </button>
  );
}

/**
 * A submit button for things that can't be undone: the first press asks "Are you sure?" and
 * shows the real button and a cancel.
 */
export function ConfirmSubmit({ children, confirmText, label }: { children: React.ReactNode; confirmText: string; label?: string }) {
  const [asking, setAsking] = useState(false);
  const { pending } = useFormStatus();
  if (!asking) {
    return (
      <button type="button" onClick={() => setAsking(true)} aria-label={label} className={`${base} ${tones.danger}`}>
        {children}
      </button>
    );
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-2" role="group" aria-label="Confirm">
      <button type="submit" disabled={pending} autoFocus className={`${base} bg-bad text-white hover:opacity-90`}>
        {pending && <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />}
        {confirmText}
      </button>
      <button type="button" disabled={pending} onClick={() => setAsking(false)} className={`${base} ${tones.plain}`}>
        Cancel
      </button>
    </span>
  );
}

export function AdminSignIn() {
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      disabled={busy}
      onClick={() => {
        setBusy(true);
        signInWithGoogle().catch(() => setBusy(false));
      }}
      className={`${base} ${tones.primary} px-4`}
    >
      {busy ? <LoaderCircle className="size-4 animate-spin" /> : <LogIn className="size-4" />} Sign in with Google
    </button>
  );
}

/**
 * Signing in from /admin skips the main app's session upkeep: remember the account so the app
 * shows it too, and tidy the address bar.
 */
export function RememberAccount() {
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.has(SIGNED_IN_PARAM)) {
      url.searchParams.delete(SIGNED_IN_PARAM);
      window.history.replaceState(null, "", url);
    }
    refreshAccount().catch(() => {});
  }, []);
  return null;
}
