/**
 * Server-only kit generation with a chain of free-tier providers.
 *
 * Text kits try, in order, whichever of these have a key configured:
 *   1. Groq free tier (llama-3.3-70b-versatile, JSON mode)
 *   2. Mistral free "Experiment" plan (mistral-small-latest, JSON mode)
 *   3. OpenRouter free model (":free" suffix, no credits needed)
 *   4. Gemini free tier, then a second Gemini model (their capacity is separate)
 * A rate limit, oversized request, outage or unusable answer moves on to the
 * next one. A malformed JSON answer is retried once on the same provider
 * first. Files (images and scanned PDFs) need a model that can see them, so
 * they go to the two Gemini models only.
 */
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createGroq, type GroqLanguageModelChatOptions } from "@ai-sdk/groq";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import {
  APICallError,
  generateText,
  NoObjectGeneratedError,
  NoOutputGeneratedError,
  Output,
  RetryError,
  type LanguageModel,
  type ModelMessage,
} from "ai";
import { normaliseKit, studyKitSchema, type DetailLevel, type StudyKit } from "@/lib/schema";
import { jsonModeInstructions } from "./prompt";

const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
/** Tried when the main model is rate limited or overloaded. */
const GEMINI_BACKUP_MODEL = process.env.GEMINI_BACKUP_MODEL || "gemini-3.1-flash-lite";
/** Free text providers get this long before the chain moves on. */
const TEXT_TIMEOUT_MS = 100_000;

type ProviderOptions = Parameters<typeof generateText>[0]["providerOptions"];

export type KitProvider = {
  name: "groq" | "mistral" | "openrouter" | "gemini";
  model: LanguageModel;
  /** Plain JSON mode: the schema goes in the prompt and zod validates the answer. */
  jsonMode: boolean;
  providerOptions?: ProviderOptions;
  timeoutMs?: number;
};

/** The main Gemini model, then the backup. */
export function geminiProviders(apiKey: string, timeoutMs?: number): KitProvider[] {
  const google = createGoogleGenerativeAI({ apiKey });
  return [...new Set([GEMINI_MODEL, GEMINI_BACKUP_MODEL])].map((id) => ({
    name: "gemini",
    model: google(id),
    jsonMode: false,
    timeoutMs,
  }));
}

/**
 * Providers for a text kit, cheapest first. With the visitor's own Gemini key
 * (offered after repeated rate limits) only that key is used.
 */
export function textProviders(userGeminiKey: string | null): KitProvider[] {
  if (userGeminiKey) return geminiProviders(userGeminiKey, TEXT_TIMEOUT_MS);
  const providers: KitProvider[] = [];

  const groqKey = process.env.GROQ_API_KEY;
  if (groqKey) {
    providers.push({
      name: "groq",
      model: createGroq({ apiKey: groqKey })(process.env.GROQ_MODEL || "llama-3.3-70b-versatile"),
      jsonMode: true,
      // Llama 3.3 has no schema-constrained decoding on Groq: use JSON mode.
      providerOptions: { groq: { structuredOutputs: false } satisfies GroqLanguageModelChatOptions },
      timeoutMs: TEXT_TIMEOUT_MS,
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
      name: "mistral",
      model: mistral.chatModel(process.env.MISTRAL_MODEL || "mistral-small-latest"),
      jsonMode: true,
      timeoutMs: TEXT_TIMEOUT_MS,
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
    providers.push({
      name: "openrouter",
      model: openrouter.chatModel(
        process.env.OPENROUTER_MODEL || "google/gemma-4-31b-it:free",
      ),
      jsonMode: true,
      timeoutMs: TEXT_TIMEOUT_MS,
    });
  }

  const geminiKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY;
  if (geminiKey) providers.push(...geminiProviders(geminiKey, TEXT_TIMEOUT_MS));

  return providers;
}

function modelId(provider: KitProvider) {
  return typeof provider.model === "string" ? provider.model : provider.model.modelId;
}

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
 * Runs the providers in order until one returns a usable kit. Throws the last
 * provider's error if none does.
 */
export async function generateKitWith(
  providers: KitProvider[],
  request: { instructions: string; messages: ModelMessage[]; detailLevel: DetailLevel },
): Promise<{ kit: StudyKit; provider: KitProvider["name"]; model: string }> {
  let lastError: unknown = new Error("No AI provider is configured.");

  for (const provider of providers) {
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const result = await generateText({
          model: provider.model,
          output: Output.object({ schema: studyKitSchema, name: "StudyKit" }),
          instructions: provider.jsonMode
            ? `${request.instructions}\n\n${jsonModeInstructions()}`
            : request.instructions,
          messages: request.messages,
          providerOptions: provider.providerOptions,
          // No silent SDK retries: the chain (and the browser countdown) handle them.
          maxRetries: 0,
          abortSignal: provider.timeoutMs ? AbortSignal.timeout(provider.timeoutMs) : undefined,
        });
        // Count limits and answer-index checks happen here because the
        // schema can't carry them; this also gives items unique ids.
        const kit = normaliseKit(result.output, request.detailLevel);
        if (kit.quiz.length < MIN_QUIZ || kit.flashcards.length < MIN_FLASHCARDS) {
          throw new UnusableKitError();
        }
        return { kit, provider: provider.name, model: modelId(provider) };
      } catch (caught) {
        const error = RetryError.isInstance(caught) ? caught.lastError : caught;
        lastError = error;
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
        break;
      }
    }
  }
  throw lastError;
}
