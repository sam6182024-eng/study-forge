/**
 * A random ID per browser, sent with requests to the AI routes so each browser gets its own
 * hourly allowance (see lib/limit-key.ts). It identifies nothing but the browser's place in
 * the hourly counts, and is never stored on the server beyond those counts.
 */

export const DEVICE_HEADER = "x-studyforge-device";
const STORAGE_KEY = "studyforge:device";
const FORMAT = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function isDeviceId(value: string | null | undefined): value is string {
  return typeof value === "string" && FORMAT.test(value);
}

let memo: string | null = null;

/** This browser's ID, created the first time (browser only). Null if storage is unavailable. */
export function deviceId(): string | null {
  if (memo) return memo;
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (isDeviceId(stored)) return (memo = stored);
    const created = crypto.randomUUID();
    localStorage.setItem(STORAGE_KEY, created);
    return (memo = created);
  } catch {
    return null;
  }
}

/** The header that carries this browser's ID, to spread into a fetch's headers. */
export function deviceHeaders(): Record<string, string> {
  const id = deviceId();
  return id ? { [DEVICE_HEADER]: id } : {};
}
