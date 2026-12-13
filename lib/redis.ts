/**
 * Shared Upstash Redis client (server only), or null when no credentials are
 * set (e.g. local dev without `vercel env pull`), so callers can fall back to
 * process memory.
 */
import { Redis } from "@upstash/redis";

let client: Redis | null | undefined;

export function getRedis(): Redis | null {
  if (client !== undefined) return client;
  // STUDYFORGE_NO_REDIS=1 runs locally on in-memory storage even though .env.local points at
  // the production database (e.g. for end-to-end tests that write data).
  if (process.env.STUDYFORGE_NO_REDIS === "1") return (client = null);
  // Upstash's own names, or the ones the Vercel Marketplace integration sets.
  const url = process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN;
  client = url && token ? new Redis({ url, token }) : null;
  return client;
}
