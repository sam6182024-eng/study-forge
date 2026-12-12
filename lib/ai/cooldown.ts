/**
 * Remembers free providers that just failed (rate limited, gone, too slow) so
 * the next kits skip them for a while instead of paying for the failure again.
 * Shared through Redis when it's configured, else per server instance. Never
 * blocks generation: a Redis problem just means nothing is skipped.
 */
import { APICallError } from "ai";
import { getRedis } from "@/lib/redis";
import { parseRetryAfterSeconds } from "@/lib/retry";

const PREFIX = "studyforge:cool:";
const memory = new Map<string, number>();

/** The ones in `ids` that are cooling down. */
export async function coolingDown(ids: string[]): Promise<Set<string>> {
  if (ids.length === 0) return new Set();
  try {
    const redis = getRedis();
    if (redis) {
      const values = await redis.mget<(string | null)[]>(...ids.map((id) => PREFIX + id));
      return new Set(ids.filter((_, i) => values[i] != null));
    }
  } catch (error) {
    console.warn("[cooldown] read failed:", error instanceof Error ? error.message : error);
    return new Set();
  }
  const now = Date.now();
  return new Set(ids.filter((id) => (memory.get(id) ?? 0) > now));
}

export async function coolDown(id: string, seconds: number) {
  memory.set(id, Date.now() + seconds * 1000);
  try {
    await getRedis()?.set(PREFIX + id, "1", { ex: Math.max(1, Math.round(seconds)) });
  } catch (error) {
    console.warn("[cooldown] write failed:", error instanceof Error ? error.message : error);
  }
}

/**
 * How long to skip a provider after this failure, or null to keep trying it.
 * Bad answers aren't the provider's fault often enough to skip it.
 */
export function cooldownSeconds(error: unknown): number | null {
  if (error instanceof Error && (error.name === "StallError" || error.name === "TimeoutError")) {
    return 10 * 60; // too slow to be useful: a thinking model, or overloaded
  }
  if (!APICallError.isInstance(error)) return null;
  const status = error.statusCode ?? 0;
  if (status === 429) {
    const wait = parseRetryAfterSeconds(error.responseHeaders, error.responseBody);
    return Math.min(Math.max(wait ?? 90, 30), 10 * 60);
  }
  // Key rejected, no free access any more, or the model was removed.
  if ([401, 402, 403, 404].includes(status)) return 60 * 60;
  if (status >= 500) return 60;
  return null;
}
