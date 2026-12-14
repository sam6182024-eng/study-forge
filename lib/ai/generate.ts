/**
 * Server-only kit generation with a chain of free-tier providers, streamed so
 * the browser can show the summary while the rest is still being written.
 *
 * Text kits (and "Ask your kit") try, in order, whichever of these have a key configured:
 *   1. Gemini free tier, then a second Gemini model (their capacity is separate).
 *      First because they're the fastest: a kit in well under a minute, where the
 *      free Gemma models on OpenRouter took 2-4 minutes.
 *   2. Groq free tier (llama-3.3-70b-versatile, JSON mode)
 *   3. Mistral free "Experiment" plan (mistral-small-latest, JSON mode)
 *   4. OpenRouter free models, in the order OPENROUTER_MODEL lists them
 * A rate limit, oversized request, outage, stall or unusable answer moves on
 * to the next one. A malformed JSON answer is retried once on the same
 * provider first. The free providers after Gemini are skipped for a while
 * after they fail (see cooldown.ts); the Gemini models never are, since a used-up
 * daily quota fails in a moment. Files (images and scanned PDFs) need a model that can see them, so
 * they go to the two Gemini models only.
 */
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createGroq, type GroqLanguageModelChatOptions } from "@ai-sdk/groq";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import {
  APICallError,
  NoObjectGeneratedError,
  NoOutputGeneratedError,
  Output,
  RetryError,
  streamText,
  type LanguageModel,
  type ModelMessage,
} from "ai";
import {
  normaliseKit,
  NOT_STUDY_MATERIAL,
  studyKitSchema,
  type DetailLevel,
  type KitOptions,
  type StudyKit,
} from "@/lib/schema";
import { jsonModeInstructions } from "./prompt";
import { coolDown, coolingDown, cooldownSeconds } from "./cooldown";

const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
/** Tried when the main model is rate limited or overloaded. */
const GEMINI_BACKUP_MODEL = process.env.GEMINI_BACKUP_MODEL || "gemini-3.1-flash-lite";
/** Free OpenRouter models with JSON mode, tried in order. Free models come and go. */
const OPENROUTER_MODELS = (process.env.OPENROUTER_MODEL || "google/gemma-4-31b-it:free,google/gemma-4-26b-a4b-it:free")
  .split(",")
  .map((m) => m.trim())
  .filter(Boolean);
/** Text providers get this long in total before the chain moves on. */
const TEXT_TIMEOUT_MS = 100_000;
/** A free model that hasn't started answering by now is overloaded or "thinking": move on. */
const FREE_FIRST_OUTPUT_MS = 25_000;
const GEMINI_FIRST_OUTPUT_MS = 45_000;

type ProviderOptions = Parameters<typeof streamText>[0]["providerOptions"];

export type KitProvider = {
  name: "groq" | "mistral" | "openrouter" | "gemini";
  model: LanguageModel;
  /** Plain JSON mode: the schema goes in the prompt and zod validates the answer. */
  jsonMode: boolean;
  providerOptions?: ProviderOptions;
  /** Total time allowed for one attempt. */
  timeoutMs?: number;
  /** Time allowed before the first piece of the answer arrives. */
  firstOutputMs?: number;
  /** Free providers are skipped for a while after they fail. */
  coolsDown?: boolean;
};

/** No output in time: the provider is overloaded or too slow to be useful. */
export class StallError extends Error {
  override name = "StallError";
}

/** The browser went away, so there's no one to generate for. */
export class ClientGoneError extends Error {
  override name = "ClientGoneError";
  constructor() {
    super("The browser closed the connection.");
  }
}

/** Every provider is skipped because it failed recently. */
export class ProvidersBusyError extends Error {
  override name = "ProvidersBusyError";
  constructor() {
    super("Every free AI provider is busy right now.");
  }
}

/** The main Gemini model, then the backup. Text kits pass timeouts; file kits don't (big PDFs take a while). */
export function geminiProviders(
  apiKey: string,
  limits: { timeoutMs?: number; firstOutputMs?: number } = {},
): KitProvider[] {
  const google = createGoogleGenerativeAI({ apiKey });
  return [...new Set([GEMINI_MODEL, GEMINI_BACKUP_MODEL])].map((id) => ({
    name: "gemini",
    model: google(id),
    jsonMode: false,
    ...limits,
  }));
}

/**
 * The models that double-check a kit's answers (see verify.ts), in order: first the other Gemini
 * model from the one that wrote the kit, so the second opinion is independent and spends separate
 * capacity; then the remaining one, for when the first is overloaded.
 */
export function checkerModels(apiKey: string, madeBy: string): LanguageModel[] {
  const google = createGoogleGenerativeAI({ apiKey });
  const ids = [...new Set([GEMINI_MODEL, GEMINI_BACKUP_MODEL])];
  ids.sort((a, b) => Number(a === madeBy) - Number(b === madeBy));
  return ids.map((id) => google(id));
}

/**
 * Providers for a text kit, fastest first. With the visitor's own Gemini key
 * (offered after repeated rate limits) only that key is used.
 */
export function textProviders(userGeminiKey: string | null): KitProvider[] {
  const geminiLimits = { timeoutMs: TEXT_TIMEOUT_MS, firstOutputMs: GEMINI_FIRST_OUTPUT_MS };
  if (userGeminiKey) return geminiProviders(userGeminiKey, geminiLimits);
  const providers: KitProvider[] = [];
  const geminiKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY;
  if (geminiKey) providers.push(...geminiProviders(geminiKey, geminiLimits));
  const free = { jsonMode: true, timeoutMs: TEXT_TIMEOUT_MS, firstOutputMs: FREE_FIRST_OUTPUT_MS, coolsDown: true };

  const groqKey = process.env.GROQ_API_KEY;
  if (groqKey) {
    providers.push({
      ...free,
      name: "groq",
      model: createGroq({ apiKey: groqKey })(process.env.GROQ_MODEL || "llama-3.3-70b-versatile"),
      // Llama 3.3 has no schema-constrained decoding on Groq: use JSON mode.
      providerOptions: { groq: { structuredOutputs: false } satisfies GroqLanguageModelChatOptions },
    });
  }

  const mistralKey = process.env.MISTRAL_API_KEY;
  if (mistralKey) {
    // OpenAI-compatible API; without schema support the client sends
    // response_format json_object, and zod checks the shape.
    const mistral = createOpenAICompatible({
      name: "mistral",
      baseURL: "https://api.mistral.ai/v1",
      apiKey: mistralKey,
    });
    providers.push({
      ...free,
      name: "mistral",
      model: mistral.chatModel(process.env.MISTRAL_MODEL || "mistral-small-latest"),
    });
  }

  const openRouterKey = process.env.OPENROUTER_API_KEY;
  if (openRouterKey) {
    const openrouter = createOpenAICompatible({
      name: "openrouter",
      baseURL: "https://openrouter.ai/api/v1",
      apiKey: openRouterKey,
      headers: { "X-Title": "StudyForge" },
    });
    for (const id of OPENROUTER_MODELS) {
      providers.push({ ...free, name: "openrouter", model: openrouter.chatModel(id) });
    }
  }

  return providers;
}

function modelId(provider: KitProvider) {
  return typeof provider.model === "string" ? provider.model : provider.model.modelId;
}

const providerKey = (provider: KitProvider) => `${provider.name}:${modelId(provider)}`;

/** The answer wasn't valid JSON or didn't match the schema: worth one retry. */
function isFormatError(error: unknown) {
  if (NoObjectGeneratedError.isInstance(error) || NoOutputGeneratedError.isInstance(error)) {
    return true;
  }
  if (error instanceof UnusableKitError) return true;
  // Groq's JSON mode rejects invalid JSON itself, with a 400.
  return (
    APICallError.isInstance(error) &&
    /json_validate_failed|failed to generate json/i.test(`${error.message} ${error.responseBody ?? ""}`)
  );
}

/** Fewer than this and the kit is too thin to study from (the exam needs at least 5). */
const MIN_QUIZ = 5;
const MIN_FLASHCARDS = 5;

export class UnusableKitError extends Error {
  constructor() {
    super("The model returned too few flashcards or quiz questions.");
  }
}

/**
 * The model found nothing to study in the material (blank, unreadable, placeholder text, not notes).
 * Final: other providers aren't asked, and the student isn't charged a kit.
 */
export class NotStudyMaterialError extends Error {
  override name = "NotStudyMaterialError";
  readonly reason: string;
  constructor(reason: string) {
    const said = reason.trim().replace(/\*\*/g, "");
    const sentence = said && !/[.!?؟。]$/.test(said) ? `${said}.` : said;
    super(
      [
        "This doesn't look like notes StudyForge can make a kit from.",
        sentence,
        "Try a clearer photo, a different file, or paste the text instead. This didn't count towards your kits.",
      ]
        .filter(Boolean)
        .join(" "),
    );
    this.reason = reason;
  }
}

type KitRequest = {
  instructions: string;
  messages: ModelMessage[];
  detailLevel: DetailLevel;
  /** Recorded on the kit; the instructions already carry them. */
  options?: KitOptions;
};

export type GenerateHooks = {
  /** Each partial answer as it streams in (the model's raw partial JSON). */
  onPartial?: (partial: unknown) => void;
  /** The partial answer so far was thrown away; the next attempt starts over. */
  onReset?: () => void;
  /** Aborts when the browser goes away. */
  signal?: AbortSignal;
  /** An attempt on `model` failed after `seconds` (not counting a browser that went away). */
  onAttemptFailed?: (model: string, seconds: number) => void;
  /** The kit is written and its answers are being double-checked (see verify.ts). */
  onChecking?: (kit: StudyKit) => void;
};

/** One streamed attempt on one provider. Throws on any failure. */
async function streamKit(
  provider: KitProvider,
  request: KitRequest,
  onPartial: (partial: unknown) => void,
  signal?: AbortSignal,
): Promise<StudyKit> {
  const controller = new AbortController();
  const stop = (reason: Error) => {
    if (!controller.signal.aborted) controller.abort(reason);
  };
  const total = provider.timeoutMs
    ? setTimeout(() => stop(new StallError(`No complete answer within ${provider.timeoutMs! / 1000}s.`)), provider.timeoutMs)
    : undefined;
  let firstOutput = provider.firstOutputMs
    ? setTimeout(() => stop(new StallError(`No output within ${provider.firstOutputMs! / 1000}s.`)), provider.firstOutputMs)
    : undefined;
  const onClientGone = () => stop(new ClientGoneError());
  if (signal?.aborted) onClientGone();
  signal?.addEventListener("abort", onClientGone, { once: true });

  try {
    // Provider errors end the stream and land here instead of being thrown.
    let streamError: unknown = null;
    const result = streamText({
      model: provider.model,
      output: Output.object({ schema: studyKitSchema, name: "StudyKit" }),
      instructions: provider.jsonMode
        ? `${request.instructions}\n\n${jsonModeInstructions()}`
        : request.instructions,
      messages: request.messages,
      providerOptions: provider.providerOptions,
      // No silent SDK retries: the chain (and the browser countdown) handle them.
      maxRetries: 0,
      abortSignal: controller.signal,
      onError: ({ error }) => {
        streamError ??= error;
      },
    });
    try {
      for await (const partial of result.partialOutputStream) {
        clearTimeout(firstOutput);
        firstOutput = undefined;
        onPartial(partial);
      }
    } catch (error) {
      if (!controller.signal.aborted) throw error;
    }
    if (controller.signal.aborted) throw controller.signal.reason;
    if (streamError) throw streamError;

    // Count limits and answer-index checks happen here because the schema
    // can't carry them; this also gives items unique ids.
    const output = await result.output;
    if (output.title.trim() === NOT_STUDY_MATERIAL) throw new NotStudyMaterialError(output.summary.tldr.trim());
    const kit = normaliseKit(output, request.detailLevel, request.options);
    if (kit.quiz.length < MIN_QUIZ || kit.flashcards.length < MIN_FLASHCARDS) {
      throw new UnusableKitError();
    }
    return kit;
  } finally {
    clearTimeout(total);
    clearTimeout(firstOutput);
    signal?.removeEventListener("abort", onClientGone);
  }
}

/**
 * Runs the providers in order until one returns a usable kit, streaming its
 * partial answer to `hooks.onPartial`. Throws the last provider's error if
 * none does.
 */
export async function generateKitWith(
  providers: KitProvider[],
  request: KitRequest,
  hooks: GenerateHooks = {},
): Promise<{ kit: StudyKit; provider: KitProvider["name"]; model: string }> {
  const noProvider = new Error("No AI provider is configured.");
  let lastError: unknown = noProvider;
  const cooling = await coolingDown(providers.filter((p) => p.coolsDown).map(providerKey));

  for (const provider of providers) {
    if (cooling.has(providerKey(provider))) {
      if (lastError === noProvider) lastError = new ProvidersBusyError();
      continue;
    }
    for (let attempt = 1; attempt <= 2; attempt++) {
      let streamed = false;
      const started = Date.now();
      try {
        const kit = await streamKit(
          provider,
          request,
          (partial) => {
            streamed = true;
            hooks.onPartial?.(partial);
          },
          hooks.signal,
        );
        return { kit, provider: provider.name, model: modelId(provider) };
      } catch (caught) {
        const error = RetryError.isInstance(caught) ? caught.lastError : caught;
        if (error instanceof ClientGoneError || error instanceof NotStudyMaterialError) throw error;
        lastError = error;
        hooks.onAttemptFailed?.(modelId(provider), (Date.now() - started) / 1000);
        if (streamed) hooks.onReset?.();
        // Message and status only; request details can include the notes.
        console.warn(
          `[generate] ${provider.name} (${modelId(provider)}) attempt ${attempt} failed:`,
          APICallError.isInstance(error)
            ? `${error.statusCode} ${error.message}`
            : error instanceof Error
              ? `${error.name}: ${error.message}`
              : error,
        );
        if (attempt === 1 && isFormatError(error)) continue;
        const skipFor = provider.coolsDown ? cooldownSeconds(error) : null;
        if (skipFor) await coolDown(providerKey(provider), skipFor);
        break;
      }
    }
  }
  throw lastError;
}

/* ---------------- short text answers ("Ask your kit") ---------------- */

type AnswerRequest = { instructions: string; prompt: string };

/** One streamed plain-text answer from one provider. Throws on any failure or an empty answer. */
async function streamAnswer(
  provider: KitProvider,
  request: AnswerRequest,
  onDelta: (text: string) => void,
  signal?: AbortSignal,
): Promise<string> {
  const controller = new AbortController();
  const stop = (reason: Error) => {
    if (!controller.signal.aborted) controller.abort(reason);
  };
  // Answers are short: a provider gets less time than for a whole kit.
  const total = setTimeout(() => stop(new StallError("No complete answer within 45s.")), 45_000);
  let firstOutput = provider.firstOutputMs
    ? setTimeout(() => stop(new StallError(`No output within ${provider.firstOutputMs! / 1000}s.`)), provider.firstOutputMs)
    : undefined;
  const onClientGone = () => stop(new ClientGoneError());
  if (signal?.aborted) onClientGone();
  signal?.addEventListener("abort", onClientGone, { once: true });

  try {
    let streamError: unknown = null;
    let text = "";
    const result = streamText({
      model: provider.model,
      instructions: request.instructions,
      prompt: request.prompt,
      maxRetries: 0,
      abortSignal: controller.signal,
      onError: ({ error }) => {
        streamError ??= error;
      },
    });
    try {
      for await (const delta of result.textStream) {
        if (!delta) continue;
        clearTimeout(firstOutput);
        firstOutput = undefined;
        text += delta;
        onDelta(delta);
      }
    } catch (error) {
      if (!controller.signal.aborted) throw error;
    }
    if (controller.signal.aborted) throw controller.signal.reason;
    if (streamError) throw streamError;
    if (!text.trim()) throw new NoOutputGeneratedError({ message: "The model returned an empty answer." });
    return text;
  } finally {
    clearTimeout(total);
    clearTimeout(firstOutput);
    signal?.removeEventListener("abort", onClientGone);
  }
}

/**
 * Runs the providers in order until one answers, streaming the text to
 * `hooks.onPartial` as it arrives (each call gets the new piece of text).
 * Same cooldowns and resets as kits; no retry on the same provider.
 */
export async function answerWith(
  providers: KitProvider[],
  request: AnswerRequest,
  hooks: GenerateHooks = {},
): Promise<{ text: string; provider: KitProvider["name"]; model: string }> {
  const noProvider = new Error("No AI provider is configured.");
  let lastError: unknown = noProvider;
  const cooling = await coolingDown(providers.filter((p) => p.coolsDown).map(providerKey));

  for (const provider of providers) {
    if (cooling.has(providerKey(provider))) {
      if (lastError === noProvider) lastError = new ProvidersBusyError();
      continue;
    }
    let streamed = false;
    try {
      const text = await streamAnswer(
        provider,
        request,
        (delta) => {
          streamed = true;
          hooks.onPartial?.(delta);
        },
        hooks.signal,
      );
      return { text, provider: provider.name, model: modelId(provider) };
    } catch (caught) {
      const error = RetryError.isInstance(caught) ? caught.lastError : caught;
      if (error instanceof ClientGoneError) throw error;
      lastError = error;
      if (streamed) hooks.onReset?.();
      console.warn(
        `[answer] ${provider.name} (${modelId(provider)}) failed:`,
        APICallError.isInstance(error)
          ? `${error.statusCode} ${error.message}`
          : error instanceof Error
            ? `${error.name}: ${error.message}`
            : error,
      );
      const skipFor = provider.coolsDown ? cooldownSeconds(error) : null;
      if (skipFor) await coolDown(providerKey(provider), skipFor);
    }
  }
  throw lastError;
}
