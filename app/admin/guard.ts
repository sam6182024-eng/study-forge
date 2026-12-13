import "server-only";
import { headers } from "next/headers";
import { getSessionUser, type SessionUser } from "@/lib/auth";

/**
 * Who's looking at /admin: the signed-in admin, "not-admin" for any other account, or null
 * when nobody is signed in. Checked on every render and in every admin action.
 */
export async function adminViewer(): Promise<SessionUser | "not-admin" | null> {
  const user = await getSessionUser(await headers());
  if (!user) return null;
  return user.isAdmin ? user : "not-admin";
}

/** For server actions: the admin, or an error (nothing happens). */
export async function requireAdmin(): Promise<SessionUser> {
  const viewer = await adminViewer();
  if (!viewer || viewer === "not-admin") throw new Error("Not allowed");
  return viewer;
}
