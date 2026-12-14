"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { DEFAULT_REMINDER_HOUR, dueEntries } from "./reminder-schedule";
import type { SavedKit } from "./store";
import { withExamDues } from "./exam-plan";
import { deviceHeaders } from "./device-id";
import { localDay } from "./srs";

/**
 * Flashcard reminders in the browser: turning them on and off, and keeping the server's copy of
 * the due-card summary current. The server never sees card content, only, per kit, how many
 * started cards fall due on which day (see lib/reminder-schedule.ts).
 */

const SETTINGS_KEY = "studyforge:reminders";

export type ReminderSettings = {
  on: boolean;
  /** Local hour, 0-23. */
  hour: number;
  /** When the next reminder is planned (from the last sync), or null when nothing is due. */
  next: { day: string; at: number } | null;
  /** Fingerprint of the last summary sent, to skip syncs that change nothing. */
  sent?: string;
  sentAt?: number;
};

const OFF: ReminderSettings = { on: false, hour: DEFAULT_REMINDER_HOUR, next: null };
const listeners = new Set<() => void>();
let cachedRaw: string | null | undefined;
let cached: ReminderSettings = OFF;

function readSettings(): ReminderSettings {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(SETTINGS_KEY);
  } catch {
    return OFF;
  }
  if (raw === cachedRaw) return cached;
  cachedRaw = raw;
  try {
    cached = raw ? { ...OFF, ...(JSON.parse(raw) as Partial<ReminderSettings>) } : OFF;
  } catch {
    cached = OFF;
  }
  return cached;
}

function writeSettings(patch: Partial<ReminderSettings>) {
  const next = { ...readSettings(), ...patch };
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
  } catch {}
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => e.key === SETTINGS_KEY && listener();
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export function useReminderSettings() {
  return useSyncExternalStore(subscribe, readSettings, () => OFF);
}

/**
 * - supported: this browser can show reminders
 * - install-first: iPhone or iPad Safari, where web push only works for a home-screen app
 * - unsupported: no push in this browser (or not yet known, while rendering on the server)
 */
export type ReminderSupport = "supported" | "install-first" | "unsupported";

export function reminderSupport(): ReminderSupport {
  if (typeof window === "undefined") return "unsupported";
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const standalone =
    window.matchMedia("(display-mode: standalone)").matches ||
    ("standalone" in navigator && (navigator as { standalone?: boolean }).standalone === true);
  if (ios && !standalone) return "install-first";
  return "serviceWorker" in navigator && "PushManager" in window && "Notification" in window ? "supported" : "unsupported";
}

/** Why turning reminders on didn't work, in words for the student. */
export class ReminderError extends Error {
  constructor(
    readonly reason: "blocked" | "dismissed" | "unavailable" | "failed",
    message: string,
  ) {
    super(message);
  }
}

function urlBase64ToUint8Array(base64: string) {
  const padded = (base64 + "=".repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(padded);
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

/** The service worker, or null if it doesn't take over within a few seconds (e.g. in dev). */
async function workerRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (!("serviceWorker" in navigator)) return null;
  return Promise.race([
    navigator.serviceWorker.ready,
    new Promise<null>((resolve) => setTimeout(() => resolve(null), 8000)),
  ]);
}

function timeZone() {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
}

/** A short fingerprint, so an unchanged summary isn't sent again. */
function fingerprint(text: string) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
}

async function postSummary(subscription: PushSubscription, hour: number, history: SavedKit[], keepalive = false) {
  const body = JSON.stringify({ subscription: subscription.toJSON(), hour, tz: timeZone(), entries: dueEntries(withExamDues(history, localDay())) });
  const res = await fetch("/api/reminders", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...deviceHeaders() },
    body,
    keepalive,
  });
  if (!res.ok) {
    const data = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new ReminderError("failed", data?.error ?? "Couldn't save your reminder. Please try again.");
  }
  const { next } = (await res.json()) as { next: ReminderSettings["next"] };
  writeSettings({ next, sent: fingerprint(body), sentAt: Date.now() });
}

/** Asks for permission, subscribes this browser and saves the schedule. */
export async function enableReminders(hour: number, history: SavedKit[]) {
  if (reminderSupport() !== "supported") throw new ReminderError("unavailable", "This browser can't show reminders.");
  if (Notification.permission === "denied") {
    throw new ReminderError(
      "blocked",
      "Notifications are blocked for StudyForge. Allow them in your browser's site settings, then try again.",
    );
  }
  const permission = await Notification.requestPermission();
  if (permission !== "granted") {
    throw new ReminderError(
      permission === "denied" ? "blocked" : "dismissed",
      permission === "denied"
        ? "Notifications are blocked for StudyForge. Allow them in your browser's site settings, then try again."
        : "Reminders need permission to show notifications.",
    );
  }
  const registration = await workerRegistration();
  if (!registration) throw new ReminderError("unavailable", "Reminders aren't available right now. Reload the page and try again.");

  const keyRes = await fetch("/api/reminders");
  if (!keyRes.ok) throw new ReminderError("unavailable", "Reminders aren't available right now.");
  const { publicKey } = (await keyRes.json()) as { publicKey: string };

  let subscription = await registration.pushManager.getSubscription();
  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey),
    });
  }
  await postSummary(subscription, hour, history);
  writeSettings({ on: true, hour });
}

/** Unsubscribes this browser and deletes its record on the server. */
export async function disableReminders() {
  const registration = await workerRegistration();
  const subscription = await registration?.pushManager.getSubscription();
  if (subscription) {
    await fetch("/api/reminders", {
      method: "DELETE",
      headers: { "Content-Type": "application/json", ...deviceHeaders() },
      body: JSON.stringify({ endpoint: subscription.endpoint }),
    }).catch(() => {
      // Unsubscribing below makes the push service reject later sends; the server then forgets it.
    });
    await subscription.unsubscribe().catch(() => {});
  }
  writeSettings({ on: false, next: null, sent: undefined, sentAt: undefined });
}

/** Changes the reminder time (and re-plans the next reminder if they're on). */
export async function setReminderHour(hour: number, history: SavedKit[]) {
  writeSettings({ hour });
  if (readSettings().on) await syncReminders(history, { force: true });
}

/** A day without a sync still refreshes, so the server record doesn't expire while in use. */
const RESYNC_AFTER_MS = 24 * 60 * 60 * 1000;

/** Sends the current due-card summary if reminders are on and it changed. */
export async function syncReminders(history: SavedKit[], opts: { force?: boolean; keepalive?: boolean } = {}) {
  const settings = readSettings();
  if (!settings.on) return;
  const registration = await workerRegistration();
  const subscription = await registration?.pushManager.getSubscription();
  if (!subscription || Notification.permission !== "granted") {
    // Notifications were switched off in the browser: show reminders as off.
    writeSettings({ on: false, next: null });
    return;
  }
  const body = JSON.stringify({
    subscription: subscription.toJSON(),
    hour: settings.hour,
    tz: timeZone(),
    entries: dueEntries(withExamDues(history, localDay())),
  });
  const fresh = settings.sentAt !== undefined && Date.now() - settings.sentAt < RESYNC_AFTER_MS;
  if (!opts.force && fresh && settings.sent === fingerprint(body)) return;
  await postSummary(subscription, settings.hour, history, opts.keepalive);
}

/**
 * Keeps the server's summary current while the app is open: after the history changes (a few
 * seconds after the last flashcard rating) and when the page is hidden or closed.
 */
export function useReminderSync(history: SavedKit[]) {
  const { on } = useReminderSettings();
  const latest = useRef(history);
  useEffect(() => {
    latest.current = history;
  });
  useEffect(() => {
    if (!on) return;
    const timer = setTimeout(() => syncReminders(history).catch(() => {}), 3000);
    return () => clearTimeout(timer);
  }, [on, history]);
  useEffect(() => {
    if (!on) return;
    const onHide = () => {
      if (document.visibilityState === "hidden") syncReminders(latest.current, { keepalive: true }).catch(() => {});
    };
    document.addEventListener("visibilitychange", onHide);
    return () => document.removeEventListener("visibilitychange", onHide);
  }, [on]);
}
