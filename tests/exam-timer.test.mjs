/** Unit tests for the optional exam timer (lib/exam-timer.ts). */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  announcePoints,
  clampMinutes,
  clock,
  reachedPoint,
  secondsLeft,
  spokenDuration,
  suggestedMinutes,
  timingOf,
} from "../lib/exam-timer.ts";

test("suggests one minute per question, within the allowed range", () => {
  assert.equal(suggestedMinutes(10), 10);
  assert.equal(suggestedMinutes(30), 30);
  assert.equal(suggestedMinutes(0), 1);
  assert.equal(clampMinutes(0), 1);
  assert.equal(clampMinutes(1000), 300);
  assert.equal(clampMinutes(Number.NaN), 1);
  assert.equal(clampMinutes(7.6), 8);
});

test("time left comes from the deadline and the clock, never below zero", () => {
  const start = 1_000_000;
  const deadline = start + 600_000; // 10 minutes
  assert.equal(secondsLeft(deadline, start), 600);
  assert.equal(secondsLeft(deadline, start + 1), 600); // a partial second still counts
  // The phone was locked for 7 minutes: the time is simply read again on return.
  assert.equal(secondsLeft(deadline, start + 420_000), 180);
  assert.equal(secondsLeft(deadline, deadline), 0);
  assert.equal(secondsLeft(deadline, deadline + 60_000), 0);
});

test("clock and spoken durations", () => {
  assert.equal(clock(0), "0:00");
  assert.equal(clock(65), "1:05");
  assert.equal(clock(1200), "20:00");
  assert.equal(clock(3723), "1:02:03");
  assert.equal(spokenDuration(30), "30 seconds");
  assert.equal(spokenDuration(1), "1 second");
  assert.equal(spokenDuration(60), "1 minute");
  assert.equal(spokenDuration(1200), "20 minutes");
  assert.equal(spokenDuration(3900), "1 hour 5 minutes");
  assert.equal(spokenDuration(7200), "2 hours");
});

test("screen readers hear the time every 5 minutes, then at 1 minute and 30 seconds", () => {
  assert.deepEqual(announcePoints(1200), [900, 600, 300, 60, 30]);
  assert.deepEqual(announcePoints(600), [300, 60, 30]);
  assert.deepEqual(announcePoints(300), [60, 30]); // not at the very start
  assert.deepEqual(announcePoints(60), [30]);
  assert.deepEqual(announcePoints(30), []);
});

test("only the latest point counts after a long pause, so there is no backlog", () => {
  assert.equal(reachedPoint(1150, 1200), null);
  assert.equal(reachedPoint(900, 1200), 900);
  assert.equal(reachedPoint(899, 1200), 900);
  // Locked from 18 minutes left to 3 minutes 20 left: one message, not three.
  assert.equal(reachedPoint(200, 1200), 300);
  assert.equal(reachedPoint(45, 1200), 60);
  assert.equal(reachedPoint(10, 1200), 30);
});

test("timing is kept only for timed exams", () => {
  assert.deepEqual(timingOf({ timeLimit: 600, timeUsed: 420 }), { timeLimit: 600, timeUsed: 420 });
  assert.deepEqual(timingOf({ timeLimit: 600, timeUsed: 0 }), { timeLimit: 600, timeUsed: 0 });
  assert.deepEqual(timingOf({}), {});
  assert.deepEqual(timingOf({ timeLimit: 600 }), {});
});
