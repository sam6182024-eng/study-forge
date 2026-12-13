import { test } from "node:test";
import assert from "node:assert/strict";
import { cameBackStep, validStartDay } from "../lib/came-back.ts";

const mon = { local: "2026-12-14", utc: "2026-12-14" };
const day = (local, utc = local) => ({ local, utc });

test("a new student is counted once, on the day they start", () => {
  const first = cameBackStep(null, mon, false);
  assert.deepEqual(first.send, { event: "start" });
  assert.deepEqual(first.next, { local: "2026-12-14", utc: "2026-12-14" });
  // Studying more the same day sends nothing.
  const again = cameBackStep(first.next, mon, false);
  assert.equal(again.send, null);
  assert.equal(again.next, first.next);
});

test("coming back on a later day within a week is counted once, under the start day", () => {
  const start = cameBackStep(null, day("2026-12-14", "2026-12-15"), false).next;
  const back = cameBackStep(start, day("2026-12-21"), false);
  assert.deepEqual(back.send, { event: "back", startedOn: "2026-12-15" });
  assert.equal(back.next.done, true);
  assert.equal(cameBackStep(back.next, day("2026-12-22"), false).send, null);
});

test("coming back after the week isn't counted, and nothing more is sent", () => {
  const start = cameBackStep(null, mon, false).next;
  const late = cameBackStep(start, day("2026-12-22"), false);
  assert.equal(late.send, null);
  assert.equal(late.next.done, true);
});

test("students from before counting began aren't counted as new", () => {
  const old = cameBackStep(null, mon, true);
  assert.equal(old.send, null);
  assert.equal(old.next.done, true);
});

test("the server only takes start days from the last 8 days", () => {
  assert.equal(validStartDay("2026-12-14", "2026-12-14"), true);
  assert.equal(validStartDay("2026-12-06", "2026-12-14"), true);
  assert.equal(validStartDay("2026-12-05", "2026-12-14"), false);
  assert.equal(validStartDay("2026-12-15", "2026-12-14"), false);
  assert.equal(validStartDay("14/12/2026", "2026-12-14"), false);
});
