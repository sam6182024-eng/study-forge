import { createHash } from "node:crypto";
import { APICallError, LoadAPIKeyError } from "ai";
import { z } from "zod";
import { rejectBots } from "@/lib/bot-check";
import { getRedis } from "@/lib/redis";
import { normaliseLearningPoints, storedKitSchema, upgradeStoredKit } from "@/lib/schema";
import { InvalidUserKeyError, isInvalidKeyError, isTemporaryStatus } from "@/lib/gemini-files";
import { looksLikeApiKey, USER_KEY_HEADER, type ApiErrorCode } from "@/lib/retry";
import { describeWait, takeQuestion, visitorId } from "@/lib/visitor-limit";
import { answerWith, ClientGoneError, ProvidersBusyError, StallError, textProviders } from "@/lib/ai/generate";
import { ASK_INSTRUCTIONS, askPrompt } from "@/lib/ai/ask-prompt";
import { ASK_STREAM_TYPE, MAX_QUESTION_CHARS, type AskStreamEvent } from "@/lib/ask-events";

export const maxDuration = 120;

/** Kits are a few dozen KB; anything far bigger isn't a real kit. */
const MAX_BODY_BYTES = 1024 * 1024;
const CACHE_TTL_SECONDS = 30 * 24 * 60 * 60;

const requestSchema = z.object({
  kit: storedKitSchema,
  question: z.string().trim().min(3, "Type a question first.").max(MAX_QUESTION_CHARS, "That question is too long."),
  /** The bit of the kit the student pressed "Explain" on. */
  focus: z.string().trim().max(4000).optional(),
});

type ErrorBody = { error: string; code: ApiErrorCode; retryAfterSeconds: number | null };

function jsonError(error: string, status: number, code: ApiErrorCode = "other", retryAfterSeconds: number | null = null) {
  const body: ErrorBody = { error, code, retryAfterSeconds };
  return Response.json(body, {
    status,
    headers: retryAfterSeconds ? { "Retry-After": String(retryAfterSeconds) } : undefined,
  });
}

const BUSY = "The free AI services are busy right now. Try again in a minute.";

function describeError(error: unknown): { status: number; body: ErrorBody } {
  const make = (status: number, message: string, code: ApiErrorCode = "other", retry: number | null = null) => ({
    status,
    body: { error: message, code, retryAfterSeconds: retry },
  });
  if (error instanceof ProvidersBusyError) return make(429, BUSY, "rate_limited", 30);
  if (error instanceof StallError || error instanceof ClientGoneError) return make(503, BUSY, "overloaded");
  if (error instanceof Error && error.name === "TimeoutError") return make(503, BUSY, "overloaded");
  if (error instanceof InvalidUserKeyError) return make(401, error.message, "invalid_key");
  if (LoadAPIKeyError.isInstance(error)) return make(500, "Server has no AI key configured.");
  if (APICallError.isInstance(error)) {
    const status = error.statusCode ?? 502;
    if (status === 429) return make(429, BUSY, "rate_limited", 30);
    if (isTemporaryStatus(status)) return make(503, BUSY, "overloaded");
    if (isInvalidKeyError(`${error.message} ${error.responseBody ?? ""}`)) {
      return make(401, "That Gemini API key was rejected by Google.", "invalid_key");
    }
  }
  console.error("[ask]", error instanceof Error ? `${error.name}: ${error.message}` : error);
  return make(502, "Couldn't get an answer right now. Please try again.");
}

/* ---------------- answer cache: the same question about the same kit is free ---------------- */

const memory = new Map<string, string>();

function cacheKey(kitJson: string, question: string, focus: string | undefined) {
  const normal = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();
  const hash = createHash("sha256").update(kitJson).update("\0").update(normal(question)).update("\0").update(normal(focus ?? ""));
  return `studyforge:answer:v1:${hash.digest("hex")}`;
}

async function getCached(key: string): Promise<string | null> {
  try {
    const redis = getRedis();
    const value = redis ? await redis.get<string>(key) : memory.get(key);
    return typeof value === "string" ? value : null;
  } catch {
    return null;
  }
}

async function setCached(key: string, answer: string) {
  try {
    const redis = getRedis();
    if (redis) await redis.set(key, answer, { ex: CACHE_TTL_SECONDS });
    else {
      if (memory.size > 500) memory.delete(memory.keys().next().value!);
      memory.set(key, answer);
    }
  } catch (error) {
    console.warn("[ask] cache write failed:", error instanceof Error ? error.message : error);
  }
}

/* ---------------- route ---------------- */

/** Answers a question about a study kit, using only that kit; streams the answer as it's written. */
export async function POST(request: Request) {
  const bot = await rejectBots();
  if (bot) return bot;

  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) return jsonError("This kit is too large.", 413);
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return jsonError("Request body must be valid JSON.", 400);
  }
  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return jsonError(issue?.path[0] === "question" ? issue.message : "That isn't a valid study kit.", 400);
  }

  const kit = normaliseLearningPoints(upgradeStoredKit(parsed.data.kit));
  const { question, focus } = parsed.data;

  const userKey: string | null = request.headers.get(USER_KEY_HEADER)?.trim() || null;
  if (userKey && !looksLikeApiKey(userKey)) return jsonError(new InvalidUserKeyError().message, 401, "invalid_key");

  const key = cacheKey(JSON.stringify(kit), question, focus);
  const cached = await getCached(key);
  if (cached) return Response.json({ answer: cached, cached: true });

  const providers = textProviders(userKey);
  if (providers.length === 0) return jsonError("Server has no AI key configured.", 500);

  let refund: (() => Promise<void>) | undefined;
  if (!userKey) {
    const allowance = await takeQuestion(visitorId(request));
    if (!allowance.ok) {
      return jsonError(
        `You've asked ${allowance.limit} questions this hour on the free tier. Try again in ${describeWait(allowance.retryAfterSeconds)}.`,
        429,
        "visitor_limit",
        allowance.retryAfterSeconds,
      );
    }
    refund = allowance.refund;
  }
  return streamAnswer(
    (onDelta, onReset) =>
      answerWith(
        providers,
        { instructions: ASK_INSTRUCTIONS, prompt: askPrompt(kit, question, focus) },
        { onPartial: (d) => onDelta(String(d)), onReset, signal: request.signal },
      ).then((r) => {
        console.info(`[ask] answer from ${r.provider} (${r.model})`);
        return r.text;
      }),
    async (answer) => {
      if (answer === null) await refund?.();
      else await setCached(key, answer);
    },
  );
}

/**
 * Streams the answer as AskStreamEvents. Waits for the first piece of text,
 * so a failure before any output is still a plain JSON error with a status.
 */
async function streamAnswer(
  produce: (onDelta: (text: string) => void, onReset: () => void) => Promise<string>,
  finish: (answer: string | null) => Promise<void>,
): Promise<Response> {
  const encoder = new TextEncoder();
  let output: ReadableStreamDefaultController<Uint8Array> | null = null;
  const early: string[] = [];
  const write = (event: AskStreamEvent) => {
    const line = `${JSON.stringify(event)}\n`;
    if (!output) return void early.push(line);
    try {
      output.enqueue(encoder.encode(line));
    } catch {
      output = null;
    }
  };
  let markStarted: () => void = () => {};
  const started = new Promise<null>((resolve) => (markStarted = () => resolve(null)));
  let sentText = false;

  type Outcome = { ok: true; text: string } | { ok: false; error: unknown };
  const job: Promise<Outcome> = produce(
    (text) => {
      sentText = true;
      write({ type: "delta", text });
      markStarted();
    },
    () => {
      if (sentText) write({ type: "reset" });
      sentText = false;
    },
  ).then(
    (text) => ({ ok: true, text }),
    (error: unknown) => ({ ok: false, error }),
  );
  const settle = async (outcome: Outcome) => {
    try {
      await finish(outcome.ok ? outcome.text : null);
    } catch (error) {
      console.error("[ask] finish failed:", error instanceof Error ? error.message : error);
    }
  };

  const first = await Promise.race([started, job]);
  if (first) {
    await settle(first);
    if (first.ok) return Response.json({ answer: first.text, cached: false });
    const { status, body } = describeError(first.error);
    return jsonError(body.error, status, body.code, body.retryAfterSeconds);
  }

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      output = controller;
      for (const line of early.splice(0)) controller.enqueue(encoder.encode(line));
      void job.then(async (outcome) => {
        if (outcome.ok) write({ type: "done" });
        else {
          const { status, body } = describeError(outcome.error);
          write({ type: "error", status, ...body });
        }
        await settle(outcome);
        try {
          output?.close();
        } catch {
          // already closed by the browser
        }
      });
    },
    cancel() {
      output = null;
    },
  });
  return new Response(stream, {
    headers: { "Content-Type": `${ASK_STREAM_TYPE}; charset=utf-8`, "Cache-Control": "no-store" },
  });
}
