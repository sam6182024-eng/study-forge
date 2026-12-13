/**
 * Accounts (server only): "Sign in with Google" through Better Auth, with users and sessions in
 * Postgres (lib/db.ts). Accounts are optional: StudyForge works fully without one, and an
 * account adds kit sync across devices and a kit allowance of its own.
 *
 * Needs DATABASE_URL, BETTER_AUTH_SECRET, GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET. Without
 * them getAuth() returns null and the app hides sign-in.
 */
import { betterAuth, type BetterAuthOptions } from "better-auth";
import type { Pool } from "pg";
import { nextCookies } from "better-auth/next-js";
import { getDb } from "./db";
import { isAdminEmail } from "./admin-access";
import { countEvent } from "./stats";
import { SITE_URL } from "./site";

/** Sessions last 30 days and renew when used, so students rarely have to sign in again. */
const SESSION_SECONDS = 30 * 24 * 60 * 60;

type Keys = { secret: string; googleId: string; googleSecret: string };

/** Better Auth settings. scripts/db-migrate.mjs uses them (with placeholder keys) to plan tables. */
export function authOptions(db: Pool, keys: Keys) {
  const { secret: BETTER_AUTH_SECRET, googleId: GOOGLE_CLIENT_ID, googleSecret: GOOGLE_CLIENT_SECRET } = keys;
  return {
    appName: "StudyForge",
    // Production signs in on the main address (the one registered with Google); local dev and
    // previews use whatever address the request came to.
    baseURL: process.env.VERCEL_ENV === "production" ? SITE_URL : undefined,
    secret: BETTER_AUTH_SECRET,
    database: db,
    socialProviders: {
      google: {
        clientId: GOOGLE_CLIENT_ID,
        clientSecret: GOOGLE_CLIENT_SECRET,
        // Shared and family computers: always let the student pick the right Google account.
        prompt: "select_account",
      },
    },
    user: {
      additionalFields: {
        // Set from /admin. A blocked account can't sign in; its sessions are deleted.
        banned: { type: "boolean", defaultValue: false, input: false },
      },
      // "Delete my account" in the account menu. Synced kits go with it (ON DELETE CASCADE).
      deleteUser: { enabled: true },
    },
    // Google's sign-in tokens are kept encrypted; StudyForge doesn't call Google with them.
    account: { encryptOAuthTokens: true },
    session: {
      expiresIn: SESSION_SECONDS,
      updateAge: 24 * 60 * 60,
      // No cookie cache: every check reads the database, so blocking an account works at once.
      // Only signed-in requests check (account, sync, kit allowance), so it stays cheap.
      cookieCache: { enabled: false },
    },
    // Shared across function instances (the default memory store isn't).
    rateLimit: { enabled: true, storage: "database" },
    advanced: { cookiePrefix: "studyforge" },
    databaseHooks: {
      user: {
        create: {
          after: async () => {
            await countEvent("signups");
          },
        },
      },
      session: {
        create: {
          // Blocked accounts can't sign in.
          before: async (session) => {
            const { rows } = await db.query<{ banned: boolean | null }>('SELECT banned FROM "user" WHERE id = $1', [
              session.userId,
            ]);
            return rows[0]?.banned ? false : undefined;
          },
        },
      },
    },
    plugins: [nextCookies()],
  } satisfies BetterAuthOptions;
}

function makeAuth() {
  const db = getDb();
  const { BETTER_AUTH_SECRET, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET } = process.env;
  if (!db || !BETTER_AUTH_SECRET || !GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET) return null;
  return betterAuth(
    authOptions(db, { secret: BETTER_AUTH_SECRET, googleId: GOOGLE_CLIENT_ID, googleSecret: GOOGLE_CLIENT_SECRET }),
  );
}

type Auth = NonNullable<ReturnType<typeof makeAuth>>;
let instance: Auth | null | undefined;

export function getAuth(): Auth | null {
  if (instance === undefined) instance = makeAuth();
  return instance;
}

export type SessionUser = { id: string; name: string; email: string; isAdmin: boolean };

/** The signed-in user for a request, or null (also when accounts aren't set up). */
export async function getSessionUser(headers: Headers): Promise<SessionUser | null> {
  const auth = getAuth();
  if (!auth) return null;
  try {
    const session = await auth.api.getSession({ headers });
    if (!session || (session.user as { banned?: boolean }).banned) return null;
    const { id, name, email, emailVerified } = session.user;
    return { id, name, email, isAdmin: isAdminEmail(email, emailVerified) };
  } catch (error) {
    console.error("[auth] session check failed:", error instanceof Error ? error.message : error);
    return null;
  }
}
