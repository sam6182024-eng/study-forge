import { getSessionUser } from "@/lib/auth";

/** Who's signed in on this browser: { user } with name, email and whether they're an admin, or null. */
export async function GET(request: Request) {
  const user = await getSessionUser(request.headers);
  return Response.json({ user }, { headers: { "Cache-Control": "private, no-store" } });
}
