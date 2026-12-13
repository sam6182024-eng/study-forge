/**
 * Server-only Postgres connection (Neon, added through the Vercel Marketplace). It holds the
 * accounts (Better Auth's tables), synced kits and the admin log. DATABASE_URL is Neon's pooled
 * connection string; without it, accounts are off and the app works as before.
 */
import { Pool } from "pg";

let pool: Pool | null | undefined;

export function getDb(): Pool | null {
  if (pool !== undefined) return pool;
  const url = process.env.DATABASE_URL;
  if (!url) return (pool = null);
  // Serverless functions are short-lived and many run at once: keep each one's pool small and
  // let Neon's pooler share the real connections.
  // Neon's URL says sslmode=require; pg already verifies the certificate, so say that outright.
  const connectionString = url.replace(/sslmode=(require|prefer|verify-ca)\b/, "sslmode=verify-full");
  pool = new Pool({ connectionString, max: 3, idleTimeoutMillis: 10_000 });
  return pool;
}
