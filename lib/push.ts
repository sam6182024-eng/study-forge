/**
 * Sends Web Push notifications (server only), signed with the app's VAPID keys.
 *
 * VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY are a key pair made once with web-push's
 * generateVAPIDKeys(). The browser subscribes with the public key; push services only accept
 * messages signed with the matching private key. Changing the pair cuts off every existing
 * subscription, so keep it.
 */
import { sendNotification, WebPushError } from "web-push";
import type { PushSubscriptionJSON } from "./reminder-store";
import { SITE_URL } from "./site";

export function vapidPublicKey() {
  return process.env.VAPID_PUBLIC_KEY || null;
}

export function pushConfigured() {
  return Boolean(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
}

export type PushResult = "sent" | "gone" | "failed";

/** Sends one notification. "gone" means the subscription no longer exists and should be dropped. */
export async function sendPush(subscription: PushSubscriptionJSON, payload: object): Promise<PushResult> {
  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!publicKey || !privateKey) throw new Error("VAPID keys are not set");
  try {
    await sendNotification(subscription, JSON.stringify(payload), {
      // Passed per call: web-push 4 exports setVapidDetails unbound.
      vapidDetails: { subject: SITE_URL.startsWith("https://") ? SITE_URL : "https://study-forge-liard.vercel.app", publicKey, privateKey },
      // A reminder is stale after a day; don't deliver it to a phone that was off all week.
      TTL: 24 * 60 * 60,
      urgency: "normal",
      topic: "due-cards",
    });
    return "sent";
  } catch (error) {
    if (error instanceof WebPushError && (error.statusCode === 404 || error.statusCode === 410)) return "gone";
    console.warn("[push] send failed:", error instanceof WebPushError ? `${error.statusCode} ${error.body}` : error);
    return "failed";
  }
}
