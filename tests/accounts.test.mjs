/** Unit tests for accounts: who's an admin (lib/admin-access.ts) and what sync accepts (lib/kit-cloud.ts). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { accountsConfigured, isAdminEmail } from "../lib/admin-access.ts";
import { MAX_KIT_BYTES, parseSavedKit, syncRequestSchema } from "../lib/kit-cloud.ts";
import { SAMPLE_KIT } from "../lib/sample-kit.ts";

test("admins are the verified emails listed in ADMIN_EMAILS, in any case or spacing", () => {
  process.env.ADMIN_EMAILS = " Teacher@Example.com , second@example.com ";
  assert.ok(isAdminEmail("teacher@example.com"));
  assert.ok(isAdminEmail("SECOND@example.com"));
  assert.ok(!isAdminEmail("student@example.com"));
  assert.ok(!isAdminEmail("teacher@example.com", false), "an unverified email never counts");
  assert.ok(!isAdminEmail(null));
  process.env.ADMIN_EMAILS = "";
  assert.ok(!isAdminEmail("teacher@example.com"), "no list, no admins");
});

test("accounts count as set up only with all four settings", () => {
  const keys = ["DATABASE_URL", "BETTER_AUTH_SECRET", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"];
  const saved = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
  for (const k of keys) process.env[k] = "x";
  assert.ok(accountsConfigured());
  delete process.env.GOOGLE_CLIENT_SECRET;
  assert.ok(!accountsConfigured());
  for (const k of keys) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

const saved = (over = {}) => ({
  id: "kit-1",
  createdAt: Date.now(),
  updatedAt: Date.now(),
  sourceNames: ["notes.pdf"],
  kit: SAMPLE_KIT,
  review: [],
  ...over,
});

test("sync accepts a real saved kit, including fields it doesn't know yet", () => {
  const kit = saved({ srs: { a: { box: 1, due: "2026-12-20", reviewedAt: 1 } }, futureField: true });
  assert.equal(parseSavedKit(kit), kit);
});

test("sync refuses broken or oversized kits", () => {
  assert.equal(parseSavedKit({ id: "x" }), null);
  assert.equal(parseSavedKit(saved({ id: "" })), null);
  assert.equal(parseSavedKit(saved({ createdAt: "yesterday" })), null);
  assert.equal(parseSavedKit(saved({ kit: { title: "no cards" } })), null);
  const huge = saved({ answers: [{ id: "a", question: "q", answer: "x".repeat(MAX_KIT_BYTES), askedAt: 1 }] });
  assert.equal(parseSavedKit(huge), null);
});

test("a sync request is limited in size", () => {
  assert.ok(syncRequestSchema.safeParse({}).success, "empty is fine");
  assert.ok(!syncRequestSchema.safeParse({ kits: Array(101).fill({}) }).success);
  assert.ok(!syncRequestSchema.safeParse({ deleted: [{ id: "x", at: -1 }] }).success);
});
