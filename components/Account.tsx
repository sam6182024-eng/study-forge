"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import {
  Cloud,
  CloudOff,
  LoaderCircle,
  LogIn,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Trash2,
  UserRound,
  Wifi,
  X,
} from "lucide-react";
import {
  currentAccount,
  deleteAccount,
  forgetAccount,
  refreshAccount,
  shouldCheckAccount,
  SIGN_IN_ERROR_PARAM,
  SIGNED_IN_PARAM,
  signInWithGoogle,
  signOut,
  useAccount,
} from "@/lib/account";
import {
  acknowledgeFirstSync,
  resetSyncState,
  syncNow,
  useCloudSync,
  useSyncStatus,
  type SyncStatus,
} from "@/lib/cloud-sync";
import {
  dismissPrompt,
  onSignInPrompt,
  promptDismissed,
  safariMayClearData,
  type PromptReason,
} from "@/lib/sign-in-prompt";
import { markOtherPromptShown } from "@/lib/rating-prompt";
import { forgetLocalKits, type SavedKit } from "@/lib/store";
import { dangerButton, ModalDialog, primaryButton, quietButton } from "./ModalDialog";

/* ---------------- session upkeep (rendered once, in StudyStudio) ---------------- */

/**
 * Checks the account on load (only for browsers that were signed in, or just came back from
 * Google), keeps kits synced, and shows sign-in errors and the "kits saved" note.
 */
export function AccountSession({ enabled, history }: { enabled: boolean; history: SavedKit[] }) {
  const account = useAccount();
  const status = useSyncStatus();
  const [notice, setNotice] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);

  useEffect(() => {
    if (!enabled) return;
    const url = new URL(window.location.href);
    const failed = url.searchParams.has(SIGN_IN_ERROR_PARAM);
    const check = shouldCheckAccount(); // before the sign-in marker leaves the address bar
    if (url.searchParams.has(SIGNED_IN_PARAM) || failed) {
      url.searchParams.delete(SIGNED_IN_PARAM);
      url.searchParams.delete(SIGN_IN_ERROR_PARAM);
      url.searchParams.delete("error");
      window.history.replaceState(null, "", url);
    }
    if (failed) {
      // Defer: state updates belong outside the effect's synchronous body.
      queueMicrotask(() =>
        setNotice({ tone: "bad", text: "Signing in didn't work. Please try again, or keep using StudyForge without an account." }),
      );
    }
    if (check) {
      refreshAccount().catch(() => {
        // Offline or the server is busy: keep the remembered account for now.
      });
    }
  }, [enabled]);

  useCloudSync(enabled ? account : null, history, () => {
    forgetAccount();
    resetSyncState();
  });

  const saved = status.firstSaved;
  useEffect(() => {
    if (!saved) return;
    const timer = setTimeout(() => {
      setNotice({
        tone: "ok",
        text: `${saved} ${saved === 1 ? "kit is" : "kits are"} now saved to your account. Sign in on another device to see ${saved === 1 ? "it" : "them"} there.`,
      });
      acknowledgeFirstSync();
    }, 0);
    return () => clearTimeout(timer);
  }, [saved]);

  if (!notice) return null;
  return (
    <div
      role={notice.tone === "bad" ? "alert" : "status"}
      className={`mx-auto mt-3 flex w-[min(80rem,calc(100%-2rem))] items-start justify-between gap-3 rounded-xl border px-4 py-2.5 text-sm ${
        notice.tone === "bad" ? "border-bad/40 bg-bad/10" : "border-accent/40 bg-accent-soft"
      }`}
    >
      <span>{notice.text}</span>
      <button onClick={() => setNotice(null)} className="shrink-0 text-muted underline-offset-4 hover:text-ink hover:underline">
        Dismiss
      </button>
    </div>
  );
}

/* ---------------- header button and menu ---------------- */

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase() || "?";
}

function syncLabel(status: SyncStatus) {
  switch (status.phase) {
    case "syncing":
      return "Syncing your kits…";
    case "synced":
      return status.full
        ? `Synced. ${status.full} ${status.full === 1 ? "kit" : "kits"} didn't fit: an account holds 100.`
        : "Your kits are synced.";
    case "offline":
      return "Offline. Your kits will sync when you're back online.";
    case "error":
      return "Couldn't sync just now. It'll try again soon.";
    default:
      return "Your kits sync to your account.";
  }
}

export function AccountButton({ enabled }: { enabled: boolean }) {
  const account = useAccount();
  const status = useSyncStatus();
  const [open, setOpen] = useState(false);
  const [dialog, setDialog] = useState<"sign-in" | "sign-out" | "delete" | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => !menuRef.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (!enabled) return null;

  if (!account) {
    return (
      <>
        <button
          onClick={() => setDialog("sign-in")}
          className="flex min-h-10 items-center gap-1.5 rounded-lg px-2 py-2 text-sm text-muted transition hover:bg-surface-2 hover:text-ink sm:px-3"
        >
          <LogIn className="size-4" />
          <span className="sr-only sm:not-sr-only">Sign in</span>
        </button>
        <SignInDialog open={dialog === "sign-in"} onClose={() => setDialog(null)} />
      </>
    );
  }

  const SyncIcon = status.phase === "syncing" ? LoaderCircle : status.phase === "offline" || status.phase === "error" ? CloudOff : Cloud;

  return (
    <div className="relative" ref={menuRef}>
      <button
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls={menuId}
        aria-label={`Account: ${account.name}`}
        className="grid size-10 place-items-center rounded-full border border-line bg-accent-soft text-sm font-semibold text-ink transition hover:border-accent"
      >
        <span aria-hidden="true">{initials(account.name)}</span>
      </button>

      {open && (
        <div
          id={menuId}
          className="absolute right-0 mt-2 w-72 rounded-xl border border-line bg-surface p-2 shadow-lg shadow-black/5 max-sm:fixed max-sm:inset-x-4 max-sm:top-16 max-sm:w-auto"
        >
          <div className="px-3 py-2">
            <p className="truncate font-medium">{account.name}</p>
            <p className="truncate text-sm text-muted">{account.email}</p>
          </div>
          <p className="flex items-center gap-2 rounded-lg bg-bg/60 px-3 py-2 text-sm text-muted" aria-live="polite">
            <SyncIcon className={`size-4 shrink-0 ${status.phase === "syncing" ? "animate-spin" : ""}`} />
            {syncLabel(status)}
          </p>
          <div className="mt-1 grid">
            <MenuItem
              icon={RefreshCw}
              onClick={() => {
                syncNow(account).catch(() => {});
              }}
            >
              Sync now
            </MenuItem>
            {account.isAdmin && (
              <Link
                href="/admin"
                className="flex min-h-10 items-center gap-2.5 rounded-lg px-3 text-sm hover:bg-surface-2"
                onClick={() => setOpen(false)}
              >
                <ShieldCheck className="size-4 text-accent" /> Admin
              </Link>
            )}
            <MenuItem
              icon={LogOut}
              onClick={() => {
                setOpen(false);
                setDialog("sign-out");
              }}
            >
              Sign out
            </MenuItem>
            <MenuItem
              icon={Trash2}
              tone="bad"
              onClick={() => {
                setOpen(false);
                setDialog("delete");
              }}
            >
              Delete account
            </MenuItem>
          </div>
        </div>
      )}

      <SignOutDialog open={dialog === "sign-out"} onClose={() => setDialog(null)} />
      <DeleteAccountDialog open={dialog === "delete"} onClose={() => setDialog(null)} />
    </div>
  );
}

function MenuItem({
  icon: Icon,
  children,
  onClick,
  tone,
}: {
  icon: typeof LogOut;
  children: React.ReactNode;
  onClick: () => void;
  tone?: "bad";
}) {
  return (
    <button
      onClick={onClick}
      className={`flex min-h-10 items-center gap-2.5 rounded-lg px-3 text-start text-sm hover:bg-surface-2 ${tone === "bad" ? "text-bad" : ""}`}
    >
      <Icon className="size-4" /> {children}
    </button>
  );
}

/* ---------------- dialogs ---------------- */

const PERKS = [
  { icon: Smartphone, title: "Your kits on every device", text: "Make a kit on your laptop, review it on your phone." },
  { icon: Cloud, title: "Never lose a kit", text: "Clearing your browser or switching computers won't wipe your kits." },
  { icon: Wifi, title: "Your own hourly kits", text: "Make kits even when school Wi-Fi has used up its shared limit." },
];

function SignInBody({ onCancel, cancelLabel }: { onCancel: () => void; cancelLabel: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <ul className="mt-4 grid gap-3">
        {PERKS.map(({ icon: Icon, title, text }) => (
          <li key={title} className="flex gap-3">
            <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-accent-soft text-accent">
              <Icon className="size-4" />
            </span>
            <span className="text-sm">
              <strong className="block font-medium">{title}</strong>
              <span className="text-muted">{text}</span>
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-4 text-xs text-muted">
        Free. StudyForge gets your name and email from Google, never your password. You can delete your account any
        time. <Link href="/privacy" className="underline underline-offset-2 hover:text-ink">Privacy</Link> ·{" "}
        <Link href="/terms" className="underline underline-offset-2 hover:text-ink">Terms</Link>
      </p>
      {error && (
        <p role="alert" className="mt-3 text-sm text-bad">
          {error}
        </p>
      )}
      <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button type="button" onClick={onCancel} className={quietButton}>
          {cancelLabel}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setError(null);
            try {
              await signInWithGoogle();
            } catch (err) {
              setError(err instanceof Error ? err.message : "Couldn't start signing in.");
              setBusy(false);
            }
          }}
          className={primaryButton}
        >
          {busy ? <LoaderCircle className="size-4 animate-spin" /> : <LogIn className="size-4" />} Sign in with Google
        </button>
      </div>
    </>
  );
}

export function SignInDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      labelId="sign-in-title"
      title="Sign in to StudyForge"
      description="An account is optional. Everything works without one."
    >
      <SignInBody onCancel={onClose} cancelLabel="Cancel" />
    </ModalDialog>
  );
}

/**
 * The one-time suggestion to sign in (see lib/sign-in-prompt.ts): a small note at the bottom of
 * the screen, not a popup, so it never stands between a student and the kit they just made.
 */
export function SignInPrompt({ enabled }: { enabled: boolean }) {
  const account = useAccount();
  const [open, setOpen] = useState<PromptReason | null>(null);
  const [signingIn, setSigningIn] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    return onSignInPrompt((reason) => {
      if (!currentAccount() && !promptDismissed()) {
        markOtherPromptShown();
        setOpen(reason);
      }
    });
  }, [enabled]);

  const close = () => {
    dismissPrompt();
    setOpen(null);
  };

  if (!enabled || account) return null;
  return (
    <>
      {open && (
        <aside
          aria-labelledby="sign-in-prompt-title"
          className="fixed inset-x-3 bottom-3 z-40 mx-auto flex max-w-md items-center gap-3 rounded-xl border border-line bg-surface p-3 pl-4 shadow-lg sm:right-4 sm:left-auto sm:mx-0 print:hidden"
        >
          {open === "reminders" ? (
            <p id="sign-in-prompt-title" className="min-w-0 flex-1 text-sm">
              <span className="font-medium">Keep your kits on every device.</span>{" "}
              <span className="text-muted">Sign in, it&apos;s optional.</span>
            </p>
          ) : (
            <p id="sign-in-prompt-title" className="min-w-0 flex-1 text-sm">
              <span className="font-medium">Your kits and progress are saved only in this browser.</span>{" "}
              <span className="text-muted">
                {safariMayClearData()
                  ? "Safari deletes them if you don't visit for a week. Sign in to back them up, free, or add StudyForge to your Home Screen."
                  : "Clearing browser data or switching device loses them. Sign in to back them up, free."}
              </span>
            </p>
          )}
          <button
            type="button"
            onClick={() => {
              close();
              setSigningIn(true);
            }}
            className="shrink-0 rounded-lg bg-accent px-3 py-2 text-sm font-medium text-accent-ink transition hover:opacity-90"
          >
            Sign in
          </button>
          <button
            type="button"
            onClick={close}
            aria-label="Not now"
            className="grid size-9 shrink-0 place-items-center rounded-lg text-muted transition hover:bg-surface-2 hover:text-ink"
          >
            <X className="size-4" />
          </button>
        </aside>
      )}
      <SignInDialog open={signingIn} onClose={() => setSigningIn(false)} />
    </>
  );
}

function SignOutDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const [warning, setWarning] = useState<string | null>(null);

  async function finish(removeKits: boolean) {
    setBusy(true);
    setWarning(null);
    const account = currentAccount();
    if (removeKits && account) {
      // Make sure the account has everything before the kits leave this browser.
      try {
        await syncNow(account);
      } catch {
        setWarning("Your latest changes haven't synced yet, so your kits were kept here. Try again when you're online.");
        setBusy(false);
        return;
      }
    }
    await signOut();
    resetSyncState();
    if (removeKits) forgetLocalKits();
    setBusy(false);
    onClose();
  }

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      labelId="sign-out-title"
      title="Sign out"
      description="Your kits stay safe in your account. Do you also want to remove them from this browser?"
    >
      <p className="mt-3 text-sm text-muted">On a shared or school computer, removing them keeps them private.</p>
      {warning && (
        <p role="alert" className="mt-3 text-sm text-bad">
          {warning}
        </p>
      )}
      <div className="mt-5 flex flex-col gap-2">
        <button type="button" disabled={busy} onClick={() => finish(true)} className={primaryButton}>
          {busy && <LoaderCircle className="size-4 animate-spin" />} Sign out and remove kits from this browser
        </button>
        <button type="button" disabled={busy} onClick={() => finish(false)} className={quietButton}>
          Sign out and keep kits here
        </button>
      </div>
    </ModalDialog>
  );
}

function DeleteAccountDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [needsSignIn, setNeedsSignIn] = useState(false);

  async function remove() {
    setBusy(true);
    setMessage(null);
    const result = await deleteAccount();
    setBusy(false);
    if (result === "deleted") {
      resetSyncState();
      onClose();
      return;
    }
    if (result === "sign-in-again") {
      setNeedsSignIn(true);
      setMessage("For your safety, please sign in again first, then delete your account.");
      return;
    }
    setMessage("Couldn't delete your account just now. Please try again.");
  }

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      labelId="delete-account-title"
      title="Delete your account?"
      description="This permanently deletes your account and the kits saved to it. Kits on this device stay here."
    >
      {message && (
        <p role="alert" className="mt-3 text-sm text-bad">
          {message}
        </p>
      )}
      <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button type="button" onClick={onClose} className={quietButton}>
          Cancel
        </button>
        {needsSignIn ? (
          <button type="button" onClick={() => signInWithGoogle().catch(() => {})} className={primaryButton}>
            <LogIn className="size-4" /> Sign in again
          </button>
        ) : (
          <button type="button" disabled={busy} onClick={remove} className={dangerButton}>
            {busy ? <LoaderCircle className="size-4 animate-spin" /> : <UserRound className="size-4" />} Delete my account
          </button>
        )}
      </div>
    </ModalDialog>
  );
}
