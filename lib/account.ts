"use client";

import { useSyncExternalStore } from "react";

/**
 * The signed-in account, as this browser knows it. A small copy is kept in localStorage so the
 * header can show it straight away; it's checked with the server on load. Students who never
 * signed in make no account requests at all.
 *
 * Signing in is Google through Better Auth (lib/auth.ts), using its HTTP endpoints directly so
 * the page doesn't load an auth library.
 */

export type Account = { id: string; name: string; email: string; isAdmin: boolean };

const ACCOUNT_KEY = "studyforge:account";
/** After a sign-in redirect, Google brings the student back here. */
export const SIGNED_IN_PARAM = "signed-in";
export const SIGN_IN_ERROR_PARAM = "sign-in-error";

const listeners = new Set<() => void>();
let cachedRaw: string | null | undefined;
let cached: Account | null = null;

function read(): Account | null {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(ACCOUNT_KEY);
  } catch {
    return null;
  }
  if (raw === cachedRaw) return cached;
  cachedRaw = raw;
  try {
    const parsed = raw ? (JSON.parse(raw) as Account) : null;
    cached = parsed && typeof parsed.id === "string" ? parsed : null;
  } catch {
    cached = null;
  }
  return cached;
}

function write(account: Account | null) {
  try {
    if (account) localStorage.setItem(ACCOUNT_KEY, JSON.stringify(account));
    else localStorage.removeItem(ACCOUNT_KEY);
  } catch {}
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => e.key === ACCOUNT_KEY && listener();
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export function useAccount() {
  return useSyncExternalStore(subscribe, read, () => null);
}

export function currentAccount() {
  return read();
}

/** Asks the server who's signed in and remembers the answer. */
export async function refreshAccount(): Promise<Account | null> {
  const res = await fetch("/api/account", { cache: "no-store" });
  if (!res.ok) throw new Error(`account check failed (${res.status})`);
  const { user } = (await res.json()) as { user: Account | null };
  write(user);
  return user;
}

/** Whether to check with the server on load: only if this browser was signed in or just signed in. */
export function shouldCheckAccount() {
  if (read()) return true;
  return new URLSearchParams(window.location.search).has(SIGNED_IN_PARAM);
}

async function post(path: string, body?: object) {
  const res = await fetch(`/api/auth/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body ?? {}),
  });
  const data = (await res.json().catch(() => null)) as { url?: string; message?: string; code?: string } | null;
  return { ok: res.ok, status: res.status, data };
}

/** Sends the student to Google; they come back to the page they were on. */
export async function signInWithGoogle() {
  const here = window.location.pathname;
  const { ok, data } = await post("sign-in/social", {
    provider: "google",
    callbackURL: `${here}?${SIGNED_IN_PARAM}=1`,
    errorCallbackURL: `${here}?${SIGN_IN_ERROR_PARAM}=1`,
  });
  if (!ok || !data?.url) throw new Error("Couldn't start signing in. Please try again.");
  window.location.href = data.url;
}

export async function signOut() {
  await post("sign-out").catch(() => {});
  write(null);
}

/**
 * Deletes the account and its synced kits. Google sign-ins older than a day must sign in again
 * first ("fresh" session), which this reports as "sign-in-again".
 */
export async function deleteAccount(): Promise<"deleted" | "sign-in-again" | "failed"> {
  const { ok, status, data } = await post("delete-user");
  if (ok) {
    write(null);
    return "deleted";
  }
  if (status === 400 || status === 401 || data?.code === "SESSION_EXPIRED") return "sign-in-again";
  return "failed";
}

/** Forget the account in this browser without asking the server (it already said "nobody"). */
export function forgetAccount() {
  write(null);
}
