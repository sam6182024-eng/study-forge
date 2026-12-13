import { z } from "zod";
import { rejectBots } from "@/lib/bot-check";
import { validStartDay } from "@/lib/came-back";
import { countEvent, utcDay } from "@/lib/stats";
import { takeVisit, visitorId } from "@/lib/visitor-limit";

const bodySchema = z.discriminatedUnion("event", [
  z.object({ event: z.literal("start") }),
  z.object({ event: z.literal("back"), startedOn: z.string().max(10) }),
]);

/**
 * The anonymous "did students come back?" count (see lib/came-back.ts): a new student started
 * today, or one who started on `startedOn` came back within a week. No ID, nothing stored but
 * the two daily totals.
 */
export async function POST(request: Request) {
  const bot = await rejectBots();
  if (bot) return bot;

  const text = await request.text();
  if (text.length > 200) return Response.json({ error: "Too long." }, { status: 413 });
  let parsed;
  try {
    parsed = bodySchema.safeParse(JSON.parse(text));
  } catch {
    return Response.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }
  if (!parsed.success) return Response.json({ error: "Unknown event." }, { status: 400 });

  const today = utcDay();
  if (parsed.data.event === "back" && !validStartDay(parsed.data.startedOn, today)) {
    return Response.json({ error: "That start day is out of range." }, { status: 400 });
  }
  if (!(await takeVisit(visitorId(request))).ok) return new Response(null, { status: 204 });

  if (parsed.data.event === "start") await countEvent("started");
  else await countEvent("came_back", 1, parsed.data.startedOn);
  return new Response(null, { status: 204 });
}
