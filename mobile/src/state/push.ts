/** Registers this phone for server push once signed in (when the build has Firebase configured). */
import * as Application from "expo-application";
import Constants from "expo-constants";
import * as Notifications from "expo-notifications";
import { registerPush } from "@/lib/push";
import { api, kv } from "./app";
import { prepareNotifications } from "./notify";
import { session } from "./session";

export function syncPush() {
  return registerPush({
    configured: Boolean(Constants.expoConfig?.extra?.pushConfigured),
    signedIn: session.getState().status === "signed-in",
    permitted: prepareNotifications,
    deviceToken: async () => String((await Notifications.getDevicePushTokenAsync()).data),
    deviceId: `android-${Application.getAndroidId()}`,
    kv,
    register: (deviceId, body) => api.registerDevice(deviceId, body),
  });
}
