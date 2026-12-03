/**
 * Dev-only switch to see the rate-limit UI without hitting a real limit.
 *
 *   http://localhost:3001/?fake429=2            next 2 generations get a fake 429 (then the real call runs)
 *   http://localhost:3001/?fake429=4&fakeWait=5 4 fakes = beats the 3 auto-retries, shows the key panel
 *   http://localhost:3001/?fake429=0            turn it off
 *
 * Only active in development: the browser only reads the URL in dev builds,
 * and the API route ignores the header unless NODE_ENV is "development".
 * Call sites are marked "Dev-only fake 429".
 */

export const FAKE_429_HEADER = "x-studyforge-fake-429";

const STORE = "studyforge:dev-fake-429";
const DEV = process.env.NODE_ENV === "development";

type State = { remaining: number; waitSeconds: number };

function read(): State | null {
  try {
    const raw = sessionStorage.getItem(STORE);
    return raw ? (JSON.parse(raw) as State) : null;
  } catch {
    return null;
  }
}

/** Picks up ?fake429=N[&fakeWait=S] from the URL (dev only). Call once on load. */
export function initFake429FromUrl() {
  if (!DEV || typeof window === "undefined") return;
  const params = new URLSearchParams(window.location.search);
  const n = params.get("fake429");
  if (n === null) return;
  const remaining = Math.max(0, Math.min(20, Number.parseInt(n, 10) || 0));
  const waitSeconds = Math.max(1, Math.min(90, Number.parseInt(params.get("fakeWait") ?? "8", 10) || 8));
  if (remaining === 0) {
    sessionStorage.removeItem(STORE);
    console.info("[dev] fake 429 turned off");
  } else {
    sessionStorage.setItem(STORE, JSON.stringify({ remaining, waitSeconds }));
    console.info(`[dev] faking 429 on the next ${remaining} generation request(s), ${waitSeconds}s wait`);
  }
}

/**
 * Uses up one fake, if any are left. Returns the wait in seconds to request
 * from the server, or null to make a real request.
 */
export function takeFake429(): number | null {
  if (!DEV) return null;
  const state = read();
  if (!state || state.remaining <= 0) return null;
  const remaining = state.remaining - 1;
  if (remaining > 0) sessionStorage.setItem(STORE, JSON.stringify({ ...state, remaining }));
  else sessionStorage.removeItem(STORE);
  console.info(`[dev] sending fake 429 (${remaining} left)`);
  return state.waitSeconds;
}
