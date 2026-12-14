/**
 * Unit tests for per-browser allowances with a per-network ceiling (lib/visitor-limit.ts) and the
 * daily kit budget (lib/ai-budget.ts). Without Redis variables both run on process memory.
 */
import { test } from "node:test";
import assert from "node:assert/strict";

delete process.env.KV_REST_API_URL;
delete process.env.KV_REST_API_TOKEN;
process.env.STUDYFORGE_NO_REDIS = "1";
process.env.DAILY_KIT_BUDGET = "5";

const limits = await import("../lib/visitor-limit.ts");
const budget = await import("../lib/ai-budget.ts");
const { isDeviceId } = await import("../lib/device-id.ts");

let n = 0;
/** A fresh network address per test, so tests don't share counts. */
const network = () => `203.0.113.${++n}`;
const browser = () => crypto.randomUUID();

test("a class on one school network each gets their own hourly kits", async () => {
  const school = network();
  for (let student = 0; student < 10; student++) {
    const who = { id: `device:${browser()}`, network: school };
    for (let k = 0; k < limits.KITS_PER_HOUR; k++) {
      assert.equal((await limits.takeKit(who)).ok, true, `student ${student}, kit ${k + 1}`);
    }
  }
});

test("one browser still stops at its own hourly allowance", async () => {
  const who = { id: `device:${browser()}`, network: network() };
  for (let k = 0; k < limits.KITS_PER_HOUR; k++) assert.equal((await limits.takeKit(who)).ok, true);
  const denied = await limits.takeKit(who);
  assert.equal(denied.ok, false);
  assert.equal(denied.network, undefined, "its own limit, not the network's");
});

test("a whole network stops at its ceiling, and says it's the network", async () => {
  const school = network();
  let allowed = 0;
  let denied;
  for (let i = 0; i < limits.KITS_PER_NETWORK_PER_HOUR + 5; i++) {
    // Every request from a "new browser", like someone clearing their data each time.
    const result = await limits.takeKit({ id: `device:${browser()}`, network: school });
    if (result.ok) allowed++;
    else denied = result;
  }
  assert.equal(allowed, limits.KITS_PER_NETWORK_PER_HOUR);
  assert.equal(denied.network, true);
});

test("a kit refused by the network ceiling doesn't use up the student's own allowance", async () => {
  const school = network();
  for (let i = 0; i < limits.KITS_PER_NETWORK_PER_HOUR; i++) {
    await limits.takeKit({ id: `device:${browser()}`, network: school });
  }
  const who = { id: `device:${browser()}`, network: school };
  assert.equal((await limits.takeKit(who)).ok, false);
  // Signed in, the same student counts only against their own allowance.
  const own = await limits.checkKitAllowance({ id: who.id, network: null });
  assert.equal(own.ok, true);
});

test("a refund gives back both the student's kit and the network's", async () => {
  const school = network();
  const who = { id: `device:${browser()}`, network: school };
  for (let k = 0; k < limits.KITS_PER_HOUR - 1; k++) await limits.takeKit(who);
  const last = await limits.takeKit(who);
  assert.equal(last.ok, true);
  await last.refund();
  assert.equal((await limits.takeKit(who)).ok, true, "the refunded slot is free again");
});

test("checking the allowance before an upload doesn't count anything", async () => {
  const who = { id: `device:${browser()}`, network: network() };
  for (let i = 0; i < 20; i++) assert.equal((await limits.checkKitAllowance(who)).ok, true);
});

test("only real random browser IDs are accepted", () => {
  assert.equal(isDeviceId(crypto.randomUUID()), true);
  assert.equal(isDeviceId("not-an-id"), false);
  assert.equal(isDeviceId(""), false);
  assert.equal(isDeviceId(null), false);
  assert.equal(isDeviceId(`${crypto.randomUUID()}x`), false);
});

test("the daily budget refuses kits past it, with the time until it resets", async () => {
  const day = Date.parse("2027-01-04T20:00:00Z"); // noon in California
  for (let k = 0; k < budget.DAILY_KIT_BUDGET; k++) assert.equal((await budget.takeBudget(day)).ok, true);
  const refused = await budget.takeBudget(day);
  assert.equal(refused.ok, false);
  assert.equal(refused.retryAfterSeconds, 12 * 3600, "until midnight Pacific");
  assert.equal((await budget.budgetLeft(day)).ok, false);
});

test("a failed kit's refund returns its place in the daily budget", async () => {
  const day = Date.parse("2027-01-05T20:00:00Z");
  const taken = [];
  for (let k = 0; k < budget.DAILY_KIT_BUDGET; k++) taken.push(await budget.takeBudget(day));
  assert.equal((await budget.takeBudget(day)).ok, false);
  await taken[0].refund();
  await taken[0].refund(); // twice is still one refund
  assert.equal((await budget.takeBudget(day)).ok, true);
  assert.equal((await budget.takeBudget(day)).ok, false);
});

test("the budget starts again on a new Pacific day", async () => {
  const lateEvening = Date.parse("2027-01-07T07:59:00Z"); // 11:59 pm in California
  const nextDay = Date.parse("2027-01-07T08:01:00Z"); // 12:01 am
  assert.notEqual(budget.budgetDay(lateEvening), budget.budgetDay(nextDay));
  assert.equal(budget.secondsUntilReset(lateEvening), 60);
  for (let k = 0; k < budget.DAILY_KIT_BUDGET; k++) await budget.takeBudget(lateEvening);
  assert.equal((await budget.takeBudget(lateEvening)).ok, false);
  assert.equal((await budget.takeBudget(nextDay)).ok, true);
});

test("Google's used-up daily quota is told apart from a per-minute limit", () => {
  const daily = {
    statusCode: 429,
    message: "Quota exceeded",
    responseBody: '{"error":{"details":[{"quotaId":"GenerateRequestsPerDayPerProjectPerModel-FreeTier"}]}}',
  };
  const perMinute = {
    statusCode: 429,
    message: "Quota exceeded",
    responseBody: '{"error":{"details":[{"quotaId":"GenerateRequestsPerMinutePerProjectPerModel-FreeTier"}]}}',
  };
  assert.equal(budget.isDailyQuotaError(daily), true);
  assert.equal(budget.isDailyQuotaError(perMinute), false);
  assert.equal(budget.isDailyQuotaError({ statusCode: 503, message: "PerDay" }), false);
  assert.equal(budget.isDailyQuotaError(new Error("PerDay")), false);
});
