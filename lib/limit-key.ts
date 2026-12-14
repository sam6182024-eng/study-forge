import { getSessionUser } from "./auth";
import { DEVICE_HEADER, isDeviceId } from "./device-id";
import { visitorId, type LimitIdentity } from "./visitor-limit";

/**
 * Whose hourly allowance a request counts against:
 * - a signed-in student: their own;
 * - a signed-out browser: its own (from the random ID it sends), and also its network
 *   address's shared ceiling, so a school on one Wi-Fi address isn't limited like one person;
 * - pages from before browser IDs: the network address's, as before.
 */
export async function limitKey(request: Request): Promise<LimitIdentity> {
  const user = await getSessionUser(request.headers);
  if (user) return { id: `user:${user.id}`, network: null };
  const device = request.headers.get(DEVICE_HEADER);
  const network = visitorId(request);
  return isDeviceId(device) ? { id: `device:${device}`, network } : { id: network, network: null };
}
