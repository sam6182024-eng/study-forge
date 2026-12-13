/**
 * What the browser may send to /api/reminders, checked on the server. Pure apart from zod, so
 * the tests can run it directly.
 */
import { z } from "zod";
import { isValidDay, isValidTimeZone, MAX_DUE_ENTRIES } from "./reminder-schedule";

/**
 * Push services the browsers use. The hourly job POSTs to the subscription's endpoint, so only
 * these hosts are accepted: anything else would let a visitor point the server at any URL.
 */
const PUSH_HOSTS = [
  "fcm.googleapis.com", // Chrome, Edge on Android, Samsung Internet, Opera
  "android.googleapis.com",
  "updates.push.services.mozilla.com", // Firefox
  "push.services.mozilla.com",
  "web.push.apple.com", // Safari, iPhone and iPad home-screen apps
  ".push.apple.com",
  ".notify.windows.com", // Edge on Windows
];

export function isPushEndpoint(value: string) {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.port || url.username || url.password) return false;
  const host = url.hostname.toLowerCase();
  return PUSH_HOSTS.some((h) => (h.startsWith(".") ? host.endsWith(h) && host.length > h.length : host === h));
}

const base64url = z.string().regex(/^[A-Za-z0-9_-]+={0,2}$/);

export const subscriptionSchema = z.object({
  endpoint: z.string().max(1000).refine(isPushEndpoint, "Not a known push service"),
  keys: z.object({ p256dh: base64url.min(40).max(200), auth: base64url.min(8).max(100) }),
});

export const entrySchema = z.object({
  kit: z.string().min(1).max(64),
  title: z.string().min(1).max(120),
  day: z.string().refine(isValidDay, "Not a date"),
  count: z.number().int().min(1).max(10_000),
});

export const syncSchema = z.object({
  subscription: subscriptionSchema,
  hour: z.number().int().min(0).max(23),
  tz: z.string().max(64).refine(isValidTimeZone, "Unknown time zone"),
  entries: z.array(entrySchema).max(MAX_DUE_ENTRIES),
});

export const unsubscribeSchema = z.object({
  endpoint: z.string().max(1000).refine(isPushEndpoint, "Not a known push service"),
});

/** Request bodies are tiny; reject anything far bigger before parsing. */
export const MAX_REMINDER_BODY_BYTES = 64 * 1024;
