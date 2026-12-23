import { rejectBots } from "@/lib/bot-check";
import { z } from "zod";
import { normaliseLearningPoints, storedKitSchema, upgradeStoredKit } from "@/lib/schema";
import { withoutPageRefs } from "@/lib/page-refs";
import { isShared, saveSharedKit, shareIdFor } from "@/lib/share-store";
import { describeWait, takeShare } from "@/lib/visitor-limit";
import { limitKey } from "@/lib/limit-key";
import { countEvent } from "@/lib/stats";

/** Kits are a few dozen KB; anything far bigger isn't a real kit. */
const MAX_BODY_BYTES = 1024 * 1024;

const requestSchema = z.object({ kit: storedKitSchema });

function jsonError(error: string, status: number, retryAfterSeconds: number | null = null) {
  return Response.json(
    { error, code: status === 429 ? "visitor_limit" : "other", retryAfterSeconds },
    { status, headers: retryAfterSeconds ? { "Retry-After": String(retryAfterSeconds) } : undefined },
  );
}

/** Saves a kit and returns the id of its read-only public link (/kit/[id]). */
export async function POST(request: Request) {
  const bot = await rejectBots();
  if (bot) return bot;

  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) return jsonError("This kit is too large to share.", 413);

  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return jsonError("Request body must be valid JSON.", 400);
  }
  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) return jsonError("That isn't a valid study kit.", 400);

  // Only what the page shows: the same cleanup imported kits get.
  const kit = withoutPageRefs(normaliseLearningPoints(upgradeStoredKit(parsed.data.kit)));
  const id = shareIdFor(kit);

  try {
    // Sharing the same kit again reuses its link and doesn't count against the limit.
    if (!(await isShared(id))) {
      const allowance = await takeShare(await limitKey(request));
      if (!allowance.ok) {
        return jsonError(
          `You've shared a lot of kits this hour. Try again in ${describeWait(allowance.retryAfterSeconds)}.`,
          429,
          allowance.retryAfterSeconds,
        );
      }
    }
    await saveSharedKit(id, kit);
    void countEvent("shares");
  } catch (error) {
    console.error("[share]", error instanceof Error ? error.message : error);
    return jsonError("Couldn't save the share link. Please try again.", 503);
  }
  return Response.json({ id });
}
