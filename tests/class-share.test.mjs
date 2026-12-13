import { test } from "node:test";
import assert from "node:assert/strict";
import { chatLinks, plainTitle, shareMessage } from "../lib/share-text.ts";

const url = "https://study-forge-liard.vercel.app/kit/AbCdEfGhIjKl";

test("the group-chat message names the kit and ends with the link", () => {
  const text = shareMessage("**Photosynthesis** and $CO_2$", url);
  assert.equal(text, `Study kit for "Photosynthesis and CO_2": summary, flashcards and a practice exam. Free, no sign-up: ${url}`);
});

test("WhatsApp and Telegram links carry the message, safely encoded", () => {
  const { whatsapp, telegram } = chatLinks('Cells & "organelles"', url);
  assert.ok(whatsapp.startsWith("https://wa.me/?text="));
  assert.equal(decodeURIComponent(whatsapp.split("text=")[1]), shareMessage('Cells & "organelles"', url));
  const t = new URL(telegram);
  assert.equal(t.origin + t.pathname, "https://t.me/share/url");
  assert.equal(t.searchParams.get("url"), url);
  assert.match(t.searchParams.get("text"), /^Study kit for "Cells & "organelles"":/);
});

test("preview titles drop formatting and long ones are cut at a word", () => {
  assert.equal(plainTitle("**Newton's** laws: $F = ma$ and \\frac{1}{2}"), "Newton's laws: F = ma and 12");
  const long = plainTitle("The French Revolution: causes, the crisis of the Ancien Régime, the Estates-General and the fall of the monarchy", 60);
  assert.ok(long.length <= 60 && long.endsWith("…") && !long.includes("  "), long);
});
