"use client";

import { useState, useSyncExternalStore } from "react";
import { Bell, BellOff, LoaderCircle } from "lucide-react";
import {
  disableReminders,
  enableReminders,
  ReminderError,
  reminderSupport,
  setReminderHour,
  useReminderSettings,
} from "@/lib/reminders";
import { requestSignInPrompt } from "@/lib/sign-in-prompt";
import type { SavedKit } from "@/lib/store";
import { LOCALE } from "@/lib/locale";

/** Times offered for the daily reminder: 6 am to 10 pm. */
const HOURS = Array.from({ length: 17 }, (_, i) => i + 6);

function hourLabel(hour: number) {
  return new Date(2000, 0, 1, hour).toLocaleTimeString(LOCALE, { hour: "numeric", minute: "2-digit", hour12: true });
}

/** "today at 5 PM", "tomorrow at 5 PM", "on Friday at 5 PM" */
function describeNext(at: number) {
  const when = new Date(at);
  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((startOfDay(when) - startOfDay(new Date())) / 86_400_000);
  const time = when.toLocaleTimeString(LOCALE, { hour: "numeric", minute: "2-digit", hour12: true });
  const day =
    days <= 0 ? "today" : days === 1 ? "tomorrow" : days < 7 ? `on ${when.toLocaleDateString(LOCALE, { weekday: "long" })}` : `on ${when.toLocaleDateString(LOCALE, { day: "numeric", month: "short" })}`;
  return `${day} at ${time}`;
}

const noSubscribe = () => () => {};

/** "Remind me when cards are due": a daily push notification at a time the student picks. */
export function ReminderToggle({ history }: { history: SavedKit[] }) {
  const support = useSyncExternalStore(noSubscribe, reminderSupport, () => "unsupported" as const);
  const settings = useReminderSettings();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (support === "unsupported") return null;

  if (support === "install-first") {
    return (
      <p className="mt-5 flex items-start gap-2 rounded-xl border border-line bg-bg/60 p-3 text-xs text-muted">
        <Bell className="mt-0.5 size-4 shrink-0 text-accent" />
        <span>
          Want a reminder when cards are due? On iPhone and iPad, add StudyForge to your Home Screen first (tap{" "}
          <strong className="text-ink">Share</strong>, then <strong className="text-ink">Add to Home Screen</strong>), then
          turn reminders on from there.
        </span>
      </p>
    );
  }

  async function act(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(err instanceof ReminderError ? err.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  const timeSelect = (
    <label className="inline-flex items-center gap-1.5">
      <span className="text-muted">at</span>
      <select
        value={settings.hour}
        disabled={busy}
        onChange={(e) => {
          const hour = Number(e.target.value);
          act(() => setReminderHour(hour, history));
        }}
        aria-label="Reminder time"
        className="min-h-9 rounded-lg border border-line bg-surface px-2 text-sm text-ink disabled:opacity-60"
      >
        {HOURS.map((h) => (
          <option key={h} value={h}>
            {hourLabel(h)}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <div className="mt-5 rounded-xl border border-line bg-bg/60 p-3 text-sm">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        {settings.on ? (
          <>
            <span className="inline-flex items-center gap-1.5 font-medium">
              <Bell className="size-4 text-accent" /> Reminders on
            </span>
            {timeSelect}
            <button
              onClick={() => act(disableReminders)}
              disabled={busy}
              className="ml-auto inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2 text-muted underline-offset-4 hover:text-ink hover:underline disabled:opacity-60"
            >
              {busy ? <LoaderCircle className="size-4 animate-spin" /> : <BellOff className="size-4" />} Turn off
            </button>
          </>
        ) : (
          <>
            <button
              onClick={() =>
                act(async () => {
                  await enableReminders(settings.hour, history);
                  requestSignInPrompt("reminders");
                })
              }
              disabled={busy}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-accent/40 bg-accent-soft px-3 font-medium text-ink transition hover:border-accent disabled:opacity-60"
            >
              {busy ? <LoaderCircle className="size-4 animate-spin" /> : <Bell className="size-4 text-accent" />} Remind me
              when cards are due
            </button>
            {timeSelect}
          </>
        )}
      </div>
      <p className="mt-2 text-xs text-muted" aria-live="polite">
        {settings.on
          ? settings.next
            ? `Next reminder ${describeNext(settings.next.at)}, for cards you've started.`
            : "Nothing due yet. You'll get a reminder on the first day cards you've studied are due."
          : "One notification a day, only when cards you've studied are due. No account needed."}
      </p>
      {error && (
        <p role="alert" className="mt-2 text-xs text-bad">
          {error}
        </p>
      )}
    </div>
  );
}
