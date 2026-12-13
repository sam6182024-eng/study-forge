/**
 * Unit tests for app/manifest.ts: every image it names exists at its declared size, and its
 * shortcuts and share target use launch parameters the app actually reads.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import manifest from "../app/manifest.ts";
import { LAUNCH_PARAMS, readLaunchParams } from "../lib/launch-params.ts";

const m = manifest();

/** Width and height of a PNG in public/, read from its header. */
function pngSize(src) {
  const bytes = readFileSync(new URL(`../public${src}`, import.meta.url));
  assert.equal(bytes.toString("ascii", 1, 4), "PNG", `${src} is not a PNG`);
  return `${bytes.readUInt32BE(16)}x${bytes.readUInt32BE(20)}`;
}

test("has the members PWABuilder requires", () => {
  for (const key of ["name", "short_name", "start_url", "icons"]) assert.ok(m[key], key);
  assert.ok(m.icons.some((i) => i.sizes === "512x512" && i.purpose === "any"));
  assert.ok(m.icons.some((i) => i.purpose === "maskable"));
});

test("every icon and screenshot exists at the size it declares", () => {
  const images = [...m.icons, ...m.screenshots, ...m.shortcuts.flatMap((s) => s.icons ?? [])];
  for (const image of images) assert.equal(pngSize(image.src), image.sizes, image.src);
});

test("screenshots cover wide and narrow screens, within the spec's limits", () => {
  assert.ok(m.screenshots.some((s) => s.form_factor === "wide"));
  assert.ok(m.screenshots.some((s) => s.form_factor === "narrow"));
  for (const s of m.screenshots) {
    const [w, h] = s.sizes.split("x").map(Number);
    // Chrome shows richer install UI only for 320-3840 px sides, at most 2.3 times longer than wide.
    assert.ok(Math.min(w, h) >= 320 && Math.max(w, h) <= 3840, s.src);
    assert.ok(Math.max(w, h) / Math.min(w, h) <= 2.3, s.src);
    assert.ok(s.label, `${s.src} needs a label`);
    if (s.form_factor === "wide") assert.ok(w > h, s.src);
    if (s.form_factor === "narrow") assert.ok(h > w, s.src);
  }
});

test("each shortcut opens something the app understands", () => {
  const kinds = m.shortcuts.map((s) => readLaunchParams(new URL(s.url, "https://x.test").searchParams, 100)?.kind ?? null);
  assert.deepEqual(kinds, [null, "sample"]);
});

test("the share target sends parameters the app reads", () => {
  assert.equal(m.share_target.action, "/");
  assert.equal(m.share_target.method, "GET");
  for (const name of Object.values(m.share_target.params)) assert.ok(LAUNCH_PARAMS.includes(name), name);
});

test("id, scope and start_url keep the app on one origin path", () => {
  assert.equal(m.id, "/");
  assert.equal(m.scope, "/");
  assert.equal(m.start_url, "/");
});
