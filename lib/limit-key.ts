import { getSessionUser } from "./auth";
import { visitorId } from "./visitor-limit";

/**
 * Whose hourly allowance a request counts against. Signed-in students get their own; everyone
 * else shares one per network address, which on school Wi-Fi means the whole school.
 */
export async function limitKey(request: Request) {
  const user = await getSessionUser(request.headers);
  return user ? `user:${user.id}` : visitorId(request);
}
