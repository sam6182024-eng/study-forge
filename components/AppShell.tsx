"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Download, WifiOff } from "lucide-react";

/** Registers the service worker (production only) so saved kits open offline. */
export function ServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker
      .register("/sw.js", { scope: "/" })
      .then(() => navigator.serviceWorker.ready)
      .then((reg) => {
        // Files loaded before the worker took over, including ones loaded on demand.
        const urls = performance
          .getEntriesByType("resource")
          .map((e) => new URL(e.name))
          .filter((u) => u.origin === location.origin && u.pathname.startsWith("/_next/static/"))
          .map((u) => u.pathname + u.search);
        reg.active?.postMessage({ type: "cache-urls", urls });
      })
      .catch(() => {
        // Offline support is a bonus; the app works without it.
      });
  }, []);
  return null;
}

function subscribeOnline(callback: () => void) {
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
}

/** A strip under the header while the device is offline. */
export function OfflineBanner() {
  const online = useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);
  if (online) return null;
  return (
    <div role="status" className="border-b border-warn/30 bg-warn-soft/70 px-4 py-2 text-center text-sm print:hidden">
      <WifiOff className="mr-1.5 inline size-4 align-[-3px] text-warn" />
      You&apos;re offline. Your saved kits, flashcards and exams still work. Making kits and asking questions need the internet.
    </div>
  );
}

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

/**
 * "Install app" where the browser supports it (Chrome, Edge, Android). On iPhone and iPad,
 * where there's no install prompt, it explains Share > Add to Home Screen instead.
 */
export function InstallButton() {
  const [installEvent, setInstallEvent] = useState<InstallEvent | null>(null);
  const [ios, setIos] = useState(false);
  const [showTip, setShowTip] = useState(false);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    const standalone = window.matchMedia("(display-mode: standalone)").matches || ("standalone" in navigator && navigator.standalone === true);
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setInstallEvent(e as InstallEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setInstallEvent(null);
    };
    const timer = setTimeout(() => {
      setInstalled(standalone);
      setIos(!standalone && /iPhone|iPad|iPod/.test(navigator.userAgent));
    }, 0);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (installed || (!installEvent && !ios)) return null;

  return (
    <span className="relative inline-flex">
      <button
        onClick={async () => {
          if (installEvent) {
            await installEvent.prompt();
            const { outcome } = await installEvent.userChoice;
            if (outcome === "accepted") setInstalled(true);
            setInstallEvent(null);
          } else {
            setShowTip((s) => !s);
          }
        }}
        aria-expanded={ios ? showTip : undefined}
        className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2 text-accent underline-offset-4 hover:underline"
      >
        <Download className="size-4" /> Install app
      </button>
      {showTip && (
        <span role="note" className="absolute bottom-full left-1/2 mb-2 w-64 -translate-x-1/2 rounded-xl border border-line bg-surface p-3 text-start text-xs text-ink shadow-lg">
          Tap the <strong>Share</strong> button in Safari, then <strong>Add to Home Screen</strong>.
        </span>
      )}
    </span>
  );
}
