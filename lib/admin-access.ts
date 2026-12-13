/** Whether Google sign-in is fully set up (all four settings present). */
export function accountsConfigured() {
  const e = process.env;
  return Boolean(e.DATABASE_URL && e.BETTER_AUTH_SECRET && e.GOOGLE_CLIENT_ID && e.GOOGLE_CLIENT_SECRET);
}

/**
 * Who may open /admin: the Google accounts listed in the ADMIN_EMAILS setting (comma separated,
 * kept in Vercel's environment variables, never in the code).
 */
export function adminEmails() {
  return (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

export function isAdminEmail(email: string | null | undefined, emailVerified = true) {
  if (!email || !emailVerified) return false;
  return adminEmails().includes(email.trim().toLowerCase());
}
