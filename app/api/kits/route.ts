import { getSessionUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { listChanged, parseSavedKit, saveChanges, syncRequestSchema } from "@/lib/kit-cloud";

/**
 * Kit sync for signed-in students (see lib/cloud-sync.ts).
 *   GET ?since=<ms> -> kits and deletions changed since then, and the time to ask from next
 *   PUT             -> save kits and deletions from this device; returns the account's copies
 */

function jsonError(error: string, status: number) {
  return Response.json({ error }, { status, headers: { "Cache-Control": "no-store" } });
}

const MAX_BODY_CHARS = 4_000_000;

async function signedIn(request: Request) {
  const db = getDb();
  if (!db) return { error: jsonError("Accounts aren't available right now.", 503) };
  const user = await getSessionUser(request.headers);
  if (!user) return { error: jsonError("Sign in to sync your kits.", 401) };
  return { db, user };
}

export async function GET(request: Request) {
  const who = await signedIn(request);
  if ("error" in who) return who.error;
  const since = Number(new URL(request.url).searchParams.get("since") ?? 0);
  try {
    const result = await listChanged(who.db, who.user.id, Number.isFinite(since) && since > 0 ? since : 0);
    return Response.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[kits] list failed:", error instanceof Error ? error.message : error);
    return jsonError("Couldn't load your kits. Please try again.", 503);
  }
}

export async function PUT(request: Request) {
  const who = await signedIn(request);
  if ("error" in who) return who.error;

  const text = await request.text();
  if (text.length > MAX_BODY_CHARS) return jsonError("Too much to sync at once.", 413);
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return jsonError("Request body must be valid JSON.", 400);
  }
  const parsed = syncRequestSchema.safeParse(body);
  if (!parsed.success) return jsonError("That isn't a valid sync request.", 400);

  const kits = parsed.data.kits.map(parseSavedKit);
  if (kits.some((k) => k === null)) return jsonError("One of the kits couldn't be read.", 400);

  try {
    const outcome = await saveChanges(who.db, who.user.id, kits as NonNullable<(typeof kits)[number]>[], parsed.data.deleted);
    return Response.json({ now: Date.now(), ...outcome }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[kits] save failed:", error instanceof Error ? error.message : error);
    return jsonError("Couldn't save your kits. Please try again.", 503);
  }
}
