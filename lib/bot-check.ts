/**
 * Server side of Vercel BotID (see instrumentation-client.ts): turns away
 * scripted requests before they spend the shared AI quota or write data.
 * Free "Basic" level. Locally (next dev) every request counts as human.
 */
import { checkBotId } from "botid/server";

const BOT_MESSAGE =
  "StudyForge couldn't verify this browser. Refresh the page and try again, or switch off extensions that block scripts.";

/** A 403 response if the request looks automated, else null. */
export async function rejectBots(): Promise<Response | null> {
  try {
    const { isBot } = await checkBotId();
    if (!isBot) return null;
  } catch (error) {
    // A BotID outage shouldn't lock students out: the hourly limit still applies.
    console.warn("[botid] check failed, allowing the request:", error instanceof Error ? error.message : error);
    return null;
  }
  return Response.json({ error: BOT_MESSAGE, code: "other", retryAfterSeconds: null }, { status: 403 });
}
