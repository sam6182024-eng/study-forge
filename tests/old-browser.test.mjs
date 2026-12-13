import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { OLD_BROWSER_ID, oldBrowserScript } from "../lib/old-browser.ts";

/** Runs the script in a pretend browser; returns whether the message was unhidden. */
function run(supportsColorMix, hasCSS = true) {
  const message = { hidden: true, removeAttribute(name) { if (name === "hidden") this.hidden = false; } };
  const document = { readyState: "interactive", getElementById: (id) => (id === OLD_BROWSER_ID ? message : null), addEventListener() {} };
  const window = hasCSS ? { CSS: { supports: () => supportsColorMix } } : {};
  vm.runInNewContext(oldBrowserScript, { window, document, CSS: window.CSS });
  return !message.hidden;
}

test("a new browser keeps the message hidden", () => {
  assert.equal(run(true), false);
});

test("an old browser shows why buttons may not work", () => {
  assert.equal(run(false), true);
  assert.equal(run(false, false), true);
});

test("the script itself is old JavaScript, so old browsers can run it", () => {
  assert.doesNotMatch(oldBrowserScript, /=>|\bconst\b|\blet\b|`|\?\.|\?\?/);
});
