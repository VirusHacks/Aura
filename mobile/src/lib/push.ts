/**
 * Server push for alerts (Firebase Cloud Messaging): registers this phone's
 * FCM token with the signed-in account, once per token. Builds without a
 * google-services.json have push off; alerts then show while the app is open.
 */
import type { Kv } from "./cache";

export type PushOutcome = "registered" | "unchanged" | "not-configured" | "signed-out" | "not-permitted" | "failed";

const TOKEN_KEY = "aura.push.token";

export async function registerPush(deps: {
  configured: boolean;
  signedIn: boolean;
  permitted: () => Promise<boolean>;
  deviceToken: () => Promise<string>;
  deviceId: string;
  kv: Kv;
  register: (deviceId: string, body: { token: string; platform: "android"; environment: "production" }) => Promise<unknown>;
}): Promise<PushOutcome> {
  if (!deps.configured) return "not-configured";
  if (!deps.signedIn) return "signed-out";
  if (!(await deps.permitted())) return "not-permitted";
  try {
    const token = await deps.deviceToken();
    if ((await deps.kv.getItem(TOKEN_KEY)) === token) return "unchanged";
    await deps.register(deps.deviceId, { token, platform: "android", environment: "production" });
    await deps.kv.setItem(TOKEN_KEY, token);
    return "registered";
  } catch {
    return "failed";
  }
}

/** Forget the registration (sign-out), so the next account registers this phone afresh. */
export const forgetPush = (kv: Kv) => kv.removeItem(TOKEN_KEY);
