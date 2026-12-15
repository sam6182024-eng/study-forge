// The answer checker when Google is busy (lib/ai/verify.ts): retries, hand-over and "not checked".
// Uses the AI SDK's mock models, so nothing is sent to Google.
import { test } from "node:test";
import assert from "node:assert/strict";
import { APICallError } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { checkItems, checkKit, isTemporaryCheckError, CHECK_ATTEMPTS_PER_MODEL } from "../lib/ai/verify.ts";
import { SAMPLE_KIT } from "../lib/sample-kit.ts";

const items = checkItems(SAMPLE_KIT);
const LETTERS = "ABCDEF";
/** The checker agreeing with every intended answer. */
const agree = JSON.stringify({
  answers: items.map((item, i) => ({ number: i + 1, reasoning: "From the notes.", answer: LETTERS[item.correctIndex] })),
});

const busy = (status = 503, body = '{"error":{"message":"The model is overloaded."}}') =>
  new APICallError({ message: status === 503 ? "high demand" : "quota", url: "https://example.test", requestBodyValues: {}, statusCode: status, responseBody: body, isRetryable: true });
const DAILY = busy(429, '{"error":{"details":[{"quotaId":"GenerateRequestsPerDayPerProjectPerModel-FreeTier"}]}}');

/** A model that fails with `failures` in turn, then answers (or keeps failing if `answers` is false). */
function model(id, failures = [], answers = true) {
  let calls = 0;
  const m = new MockLanguageModelV4({
    modelId: id,
    doGenerate: async () => {
      const failure = failures[calls++];
      if (failure) throw failure;
      if (!answers) throw failures.at(-1) ?? busy();
      return {
        content: [{ type: "text", text: agree }],
        finishReason: { unified: "stop", raw: undefined },
        usage: {
          inputTokens: { total: 10, noCache: 10, cacheRead: undefined, cacheWrite: undefined },
          outputTokens: { total: 20, text: 20, reasoning: undefined },
        },
        warnings: [],
      };
    },
  });
  return { m, calls: () => calls };
}

const source = [{ type: "text", text: "notes" }];
const noWait = async () => {};
const quiet = (fn) => async () => {
  const { warn, info } = console;
  console.warn = console.info = () => {};
  try {
    await fn();
  } finally {
    console.warn = warn;
    console.info = info;
  }
};

test("a busy second model is tried again, and its check counts as independent", quiet(async () => {
  const other = model("gemini-3.1-flash-lite", [busy(), busy()]);
  const writer = model("gemini-3.5-flash-lite");
  const r = await checkKit(SAMPLE_KIT, { models: [other.m, writer.m], source, writtenBy: "gemini-3.5-flash-lite", sleep: noWait });
  assert.equal(r.checked, true);
  assert.equal(r.checkedBy, "other");
  assert.equal(r.attempts, 3);
  assert.equal(writer.calls(), 0, "the writer wasn't needed");
}));

test("when the second model stays busy, the writer checks its own questions afresh", quiet(async () => {
  const other = model("gemini-3.1-flash-lite", [busy()], false);
  const writer = model("gemini-3.5-flash-lite");
  const r = await checkKit(SAMPLE_KIT, { models: [other.m, writer.m], source, writtenBy: "gemini-3.5-flash-lite", sleep: noWait });
  assert.equal(other.calls(), CHECK_ATTEMPTS_PER_MODEL, "three tries, no more");
  assert.equal(r.checked, true);
  assert.equal(r.checkedBy, "same");
  assert.equal(r.attempts, CHECK_ATTEMPTS_PER_MODEL + 1);
}));

test("when every model stays busy the kit comes back whole, marked not checked", quiet(async () => {
  const a = model("gemini-3.1-flash-lite", [busy()], false);
  const b = model("gemini-3.5-flash-lite", [busy(500)], false);
  const r = await checkKit(SAMPLE_KIT, { models: [a.m, b.m], source, writtenBy: "gemini-3.5-flash-lite", sleep: noWait });
  assert.equal(r.checked, false);
  assert.equal(r.checkedBy, null);
  assert.equal(r.attempts, 2 * CHECK_ATTEMPTS_PER_MODEL);
  assert.equal(r.kit, SAMPLE_KIT, "nothing is lost");
  assert.deepEqual(r.dropped, []);
}));

test("a used-up daily quota isn't retried (it lasts until midnight Pacific)", quiet(async () => {
  const a = model("gemini-3.1-flash-lite", [DAILY], false);
  const b = model("gemini-3.5-flash-lite", [DAILY], false);
  const r = await checkKit(SAMPLE_KIT, { models: [a.m, b.m], source, writtenBy: "x", sleep: noWait });
  assert.equal(a.calls(), 1);
  assert.equal(b.calls(), 1);
  assert.equal(r.checked, false);
}));

test("an unreadable answer moves on to the next model without retrying", quiet(async () => {
  const garbled = new MockLanguageModelV4({
    modelId: "gemini-3.1-flash-lite",
    doGenerate: async () => ({
      content: [{ type: "text", text: "not json" }],
      finishReason: { unified: "stop", raw: undefined },
      usage: { inputTokens: { total: 1, noCache: 1 }, outputTokens: { total: 1, text: 1 } },
      warnings: [],
    }),
  });
  const writer = model("gemini-3.5-flash-lite");
  const r = await checkKit(SAMPLE_KIT, { models: [garbled, writer.m], source, writtenBy: "gemini-3.5-flash-lite", sleep: noWait });
  assert.equal(r.attempts, 2);
  assert.equal(r.checkedBy, "same");
}));

test("a kit written by another provider is checked independently by either Gemini model", quiet(async () => {
  const a = model("gemini-3.5-flash-lite", [busy()], false);
  const b = model("gemini-3.1-flash-lite");
  const r = await checkKit(SAMPLE_KIT, { models: [a.m, b.m], source, writtenBy: "llama-3.3-70b-versatile", sleep: noWait });
  assert.equal(r.checkedBy, "other");
}));

test("retries wait between tries, longer the second time", quiet(async () => {
  const waits = [];
  const other = model("gemini-3.1-flash-lite", [busy(), busy()]);
  await checkKit(SAMPLE_KIT, {
    models: [other.m],
    source,
    sleep: async (ms) => void waits.push(ms),
  });
  assert.equal(waits.length, 2);
  assert.ok(waits[0] >= 1600 && waits[0] <= 2400, `first wait ${waits[0]}`);
  assert.ok(waits[1] >= 4000 && waits[1] <= 6000, `second wait ${waits[1]}`);
}));

test("which failures count as temporary", () => {
  assert.equal(isTemporaryCheckError(busy(503)), true);
  assert.equal(isTemporaryCheckError(busy(500)), true);
  assert.equal(isTemporaryCheckError(busy(429, '{"error":{"message":"per minute"}}')), true);
  assert.equal(isTemporaryCheckError(DAILY), false);
  assert.equal(isTemporaryCheckError(busy(400)), false);
  assert.equal(isTemporaryCheckError(busy(403)), false);
  assert.equal(isTemporaryCheckError(new Error("TimeoutError")), false);
});
