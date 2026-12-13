"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { changedAt, mergeKit, sameKit } from "./kit-merge";
import { forgetDeleted, readDeleted, readHistory, writeSyncedHistory, type SavedKit } from "./store";
import type { Account } from "./account";

/**
 * Keeps this browser's kits and the signed-in account's kits the same (see lib/kit-cloud.ts for
 * the server side). The browser stays the main copy, so everything works offline; a sync:
 *   1. fetches what changed in the account since the last sync and merges it in,
 *   2. sends kits changed here since they were last confirmed, and deletions,
 *   3. stores the account's merged copies.
 * It runs after signing in, a few seconds after studying, and when the tab comes back.
 */

type CloudKit = { id: string; deleted: false; updatedAt: number; kit: SavedKit } | { id: string; deleted: true; updatedAt: number };

type SyncState = {
  userId: string;
  /** Server time of the last fetch. */
  since: number;
  /** Kit id -> updatedAt the account last confirmed. */
  confirmed: Record<string, number>;
};

export type SyncStatus = {
  phase: "idle" | "syncing" | "synced" | "offline" | "error";
  at?: number;
  /** Kits that didn't fit in the account (it holds MAX_ACCOUNT_KITS). */
  full?: number;
  /** Set once, after the first sync on this device, to say how many kits it saved. */
  firstSaved?: number;
};

const STATE_KEY = "studyforge:sync";
/** Requests stay well under the 4.5 MB request limit. */
const MAX_BATCH_CHARS = 2_000_000;

let status: SyncStatus = { phase: "idle" };
const listeners = new Set<() => void>();
function setStatus(next: SyncStatus) {
  status = next;
  listeners.forEach((l) => l());
}

export function useSyncStatus() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => status,
    () => status,
  );
}

function readState(userId: string): SyncState {
  try {
    const parsed = JSON.parse(localStorage.getItem(STATE_KEY) ?? "null") as SyncState | null;
    if (parsed?.userId === userId) return parsed;
  } catch {}
  return { userId, since: 0, confirmed: {} };
}

function writeState(state: SyncState) {
  try {
    localStorage.setItem(STATE_KEY, JSON.stringify(state));
  } catch {}
}

/** Forgets what was synced (signing out), so the next account starts fresh. */
export function resetSyncState() {
  try {
    localStorage.removeItem(STATE_KEY);
  } catch {}
  setStatus({ phase: "idle" });
}

/** Folds the account's copies into the kits as they are right now (the student may have studied meanwhile). */
function applyResults(results: CloudKit[]) {
  if (results.length === 0) return;
  const byId = new Map(readHistory().map((k) => [k.id, k]));
  let changed = false;
  for (const r of results) {
    const local = byId.get(r.id);
    if (r.deleted) {
      // A deletion wins unless the kit changed here after it.
      if (local && changedAt(local) <= r.updatedAt) {
        byId.delete(r.id);
        changed = true;
      }
      continue;
    }
    const next = local ? mergeKit(local, r.kit) : r.kit;
    if (!local || !sameKit(local, next)) {
      byId.set(r.id, next);
      changed = true;
    }
  }
  if (changed) writeSyncedHistory([...byId.values()]);
}

function batches(kits: SavedKit[]) {
  const out: SavedKit[][] = [];
  let current: SavedKit[] = [];
  let size = 0;
  for (const kit of kits) {
    const n = JSON.stringify(kit).length;
    if (current.length && (size + n > MAX_BATCH_CHARS || current.length >= 50)) {
      out.push(current);
      current = [];
      size = 0;
    }
    current.push(kit);
    size += n;
  }
  if (current.length) out.push(current);
  return out;
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { cache: "no-store", ...init });
  if (res.status === 401) throw new SignedOutError();
  if (!res.ok) throw new Error(`sync failed (${res.status})`);
  return (await res.json()) as T;
}

export class SignedOutError extends Error {}

let running: Promise<void> | null = null;
let again = false;

/** Runs one sync (or queues another one if a sync is already running). */
export function syncNow(account: Account): Promise<void> {
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    do {
      again = false;
      await syncOnce(account);
    } while (again);
  })().finally(() => {
    running = null;
  });
  return running;
}

async function syncOnce(account: Account) {
  if (!navigator.onLine) {
    setStatus({ ...status, phase: "offline" });
    return;
  }
  setStatus({ ...status, phase: "syncing" });
  const state = readState(account.id);
  const firstSync = state.since === 0;
  try {
    // 1. What changed in the account (a little overlap is harmless: merging is idempotent).
    const pulled = await request<{ now: number; kits: CloudKit[] }>(
      `/api/kits?since=${Math.max(0, state.since - 5000)}`,
    );
    applyResults(pulled.kits);
    for (const r of pulled.kits) state.confirmed[r.id] = r.updatedAt;

    // 2. What changed here since the account last confirmed it.
    const deletedMap = readDeleted();
    const deleted = Object.entries(deletedMap).map(([id, at]) => ({ id, at }));
    const changed = readHistory().filter((k) => changedAt(k) > (state.confirmed[k.id] ?? -1));
    let full = 0;
    const groups = batches(changed);
    if (groups.length === 0 && deleted.length) groups.push([]);
    for (const [i, kits] of groups.entries()) {
      const pushed = await request<{ now: number; results: CloudKit[]; full: string[] }>("/api/kits", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kits, deleted: i === 0 ? deleted : [] }),
      });
      applyResults(pushed.results);
      for (const r of pushed.results) state.confirmed[r.id] = r.updatedAt;
      full += pushed.full.length;
      if (i === 0) forgetDeleted(deleted.map((d) => d.id));
    }

    state.since = pulled.now;
    writeState(state);
    setStatus({
      phase: "synced",
      at: Date.now(),
      full: full || undefined,
      firstSaved: firstSync && changed.length ? changed.length : status.firstSaved,
    });
  } catch (error) {
    setStatus({ ...status, phase: error instanceof SignedOutError ? "idle" : navigator.onLine ? "error" : "offline" });
    throw error;
  }
}

/**
 * Syncs while signed in: right away, a few seconds after the kits change, and when the tab is
 * shown again or the device comes back online. Calls onSignedOut if the session has ended.
 */
export function useCloudSync(account: Account | null, history: SavedKit[], onSignedOut: () => void) {
  const signedOut = useRef(onSignedOut);
  useEffect(() => {
    signedOut.current = onSignedOut;
  });

  useEffect(() => {
    if (!account) return;
    const run = () =>
      syncNow(account).catch((error) => {
        if (error instanceof SignedOutError) signedOut.current();
      });
    const timer = setTimeout(run, 2000);
    return () => clearTimeout(timer);
  }, [account, history]);

  useEffect(() => {
    if (!account) return;
    const run = () =>
      syncNow(account).catch((error) => {
        if (error instanceof SignedOutError) signedOut.current();
      });
    const onVisible = () => document.visibilityState === "visible" && run();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", run);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", run);
    };
  }, [account]);
}

/** Clears the "N kits saved to your account" note once it's been shown. */
export function acknowledgeFirstSync() {
  setStatus({ ...status, firstSaved: undefined });
}
