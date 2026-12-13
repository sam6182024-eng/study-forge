import { toNextJsHandler } from "better-auth/next-js";
import { getAuth } from "@/lib/auth";

/** Better Auth's endpoints: Google sign-in and its callback, session, sign-out, delete account. */

function notSetUp() {
  return Response.json({ error: "Accounts aren't available right now." }, { status: 404 });
}

export async function GET(request: Request) {
  const auth = getAuth();
  return auth ? toNextJsHandler(auth).GET(request) : notSetUp();
}

export async function POST(request: Request) {
  const auth = getAuth();
  return auth ? toNextJsHandler(auth).POST(request) : notSetUp();
}
