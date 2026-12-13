/**
 * Unit tests for the server side of flashcard reminders: request checks (lib/reminder-request.ts)
 * and storage and claiming (lib/reminder-store.ts), using its in-memory fallback (no Redis
 * credentials in the test environment).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { isPushEndpoint, syncSchema, unsubscribeSchema } from "../lib/reminder-request.ts";

delete process.env.UPSTASH_REDIS_REST_URL;
delete process.env.KV_REST_API_URL;
const store = await import("../lib/reminder-store.ts");

const KEYS = { p256dh: "B".repeat(87), auth: "A".repeat(22) };
const sub = (n = 1) => ({ endpoint: `https://fcm.googleapis.com/fcm/send/device-${n}`, keys: KEYS });
const entry = (day, count = 3) => ({ kit: "k1", title: "Biology", day, count });

test("only real push services are accepted as endpoints", () => {
  for (const ok of [
    "https://fcm.googleapis.com/fcm/send/abc",
    "https://updates.push.services.mozilla.com/wpush/v2/abc",
    "https://web.push.apple.com/QGz",
    "https://wns2-par02p.notify.windows.com/w/?token=abc",
  ]) {
    assert.ok(isPushEndpoint(ok), ok);
  }
  for (const bad of [
    "http://fcm.googleapis.com/fcm/send/abc", // not https
    "https://fcm.googleapis.com:8443/x", // odd port
    "https://evil.example/fcm.googleapis.com",
    "https://fcm.googleapis.com.evil.example/x",
    "https://notify.windows.com/x", // bare suffix without a subdomain
    "https://169.254.169.254/latest/meta-data",
    "https://user:pass@fcm.googleapis.com/x",
    "not a url",
  ]) {
    assert.ok(!isPushEndpoint(bad), bad);
  }
});

test("a valid sync request passes", () => {
  const r = syncSchema.safeParse({ subscription: sub(), hour: 17, tz: "Asia/Dubai", entries: [entry("2026-12-15")] });
  assert.ok(r.success);
});

test("bad sync requests are rejected", () => {
  const good = { subscription: sub(), hour: 17, tz: "Asia/Dubai", entries: [entry("2026-12-15")] };
  for (const [name, change] of [
    ["hour 24", { hour: 24 }],
    ["hour 7.5", { hour: 7.5 }],
    ["unknown zone", { tz: "Nowhere/Land" }],
    ["impossible date", { entries: [entry("2026-02-30")] }],
    ["zero count", { entries: [entry("2026-12-15", 0)] }],
    ["too many entries", { entries: Array.from({ length: 401 }, () => entry("2026-12-15")) }],
    ["foreign endpoint", { subscription: { ...sub(), endpoint: "https://evil.example/x" } }],
    ["missing keys", { subscription: { endpoint: sub().endpoint } }],
  ]) {
    assert.ok(!syncSchema.safeParse({ ...good, ...change }).success, name);
  }
});

test("unsubscribe takes only a push endpoint", () => {
  assert.ok(unsubscribeSchema.safeParse({ endpoint: sub().endpoint }).success);
  assert.ok(!unsubscribeSchema.safeParse({ endpoint: "https://evil.example/x" }).success);
});

test("reminderId is stable per endpoint and short", () => {
  assert.equal(store.reminderId(sub(1).endpoint), store.reminderId(sub(1).endpoint));
  assert.notEqual(store.reminderId(sub(1).endpoint), store.reminderId(sub(2).endpoint));
  assert.equal(store.reminderId(sub(1).endpoint).length, 22);
});

test("saving queues the next reminder; nothing due means nothing queued", async () => {
  const now = Date.parse("2026-12-15T08:00:00Z"); // 12:00 in Dubai
  const { id, plan } = await store.upsertReminder({ subscription: sub(10), hour: 17, tz: "Asia/Dubai", entries: [entry("2026-12-15")] }, now);
  assert.equal(plan.day, "2026-12-15");
  assert.equal(await store.queuedAt(id), Date.parse("2026-12-15T13:00:00Z"));

  await store.upsertReminder({ subscription: sub(10), hour: 17, tz: "Asia/Dubai", entries: [] }, now);
  assert.equal(await store.queuedAt(id), null);
  await store.deleteReminder(id);
});

test("claiming takes only due reminders, once", async () => {
  const now = Date.parse("2026-12-15T08:00:00Z");
  const a = await store.upsertReminder({ subscription: sub(20), hour: 17, tz: "Asia/Dubai", entries: [entry("2026-12-15")] }, now);
  const b = await store.upsertReminder({ subscription: sub(21), hour: 17, tz: "Asia/Dubai", entries: [entry("2026-12-20")] }, now);

  const at17 = Date.parse("2026-12-15T13:05:00Z");
  const first = await store.claimDueReminders(at17, 100);
  assert.deepEqual(first.map((c) => c.id), [a.id]);
  assert.equal(first[0].record.nextDay, "2026-12-15");
  assert.deepEqual(await store.claimDueReminders(at17, 100), [], "a second run gets nothing");

  await store.deleteReminder(a.id);
  await store.deleteReminder(b.id);
});

test("re-syncing keeps lastSentDay, so there's never a second reminder the same day", async () => {
  const now = Date.parse("2026-12-15T13:10:00Z"); // just after 17:00 in Dubai
  const id = store.reminderId(sub(30).endpoint);
  const record = { subscription: sub(30), hour: 17, tz: "Asia/Dubai", entries: [entry("2026-12-15")], lastSentDay: "2026-12-15", nextDay: null };
  await store.saveReminder(id, record, now);
  const { plan } = await store.upsertReminder({ subscription: sub(30), hour: 17, tz: "Asia/Dubai", entries: [entry("2026-12-15")] }, now);
  assert.equal(plan.day, "2026-12-16");
  await store.deleteReminder(id);
});

test("deleting removes the record and its queue entry", async () => {
  const now = Date.parse("2026-12-15T08:00:00Z");
  const { id } = await store.upsertReminder({ subscription: sub(40), hour: 17, tz: "Asia/Dubai", entries: [entry("2026-12-15")] }, now);
  await store.deleteReminder(id);
  assert.equal(await store.queuedAt(id), null);
  assert.deepEqual(await store.claimDueReminders(Date.parse("2026-12-16T00:00:00Z"), 100), []);
});

test("the hourly job needs the cron secret, and skips reminders that are hours late", async () => {
  process.env.CRON_SECRET = "test-secret-0123456789";
  process.env.VAPID_PUBLIC_KEY = "test-public";
  process.env.VAPID_PRIVATE_KEY = "test-private";
  const { POST } = await import("../app/api/reminders/send/route.ts");
  const call = (auth) =>
    POST(new Request("http://localhost/api/reminders/send", { method: "POST", headers: auth ? { authorization: auth } : {} }));

  assert.equal((await call()).status, 401);
  assert.equal((await call("Bearer wrong")).status, 401);

  // Planned two days ago (the job was down): skipped, no push sent, and planned again.
  const twoDaysAgo = Date.now() - 2 * 24 * 60 * 60 * 1000;
  const { id } = await store.upsertReminder(
    { subscription: sub(50), hour: 17, tz: "UTC", entries: [entry("2020-01-01")] },
    twoDaysAgo,
  );
  const res = await call("Bearer test-secret-0123456789");
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { claimed: 1, sent: 0, gone: 0, failed: 0, skipped: 1 });
  assert.ok((await store.queuedAt(id)) > Date.now(), "planned again for a future hour");
  await store.deleteReminder(id);
});
