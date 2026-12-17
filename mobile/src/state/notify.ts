/**
 * Alert notifications on the phone. A trip alert raises a local notification
 * at once (works without Firebase); server push (FCM) arrives on the same channel.
 */
import * as Notifications from "expo-notifications";
import { AndroidImportance } from "expo-notifications";
import { Platform } from "react-native";
import { getAqiBand } from "@aura/lib/aqi";
import type { PollutionAlert } from "@aura/types/api";

export const ALERT_CHANNEL = "air-alerts";

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

let ready: Promise<boolean> | null = null;

/** Creates the alert channel (Android 13+ shows the permission prompt only after a channel exists), then asks. */
export function prepareNotifications(): Promise<boolean> {
  ready ??= (async () => {
    if (Platform.OS === "android") {
      await Notifications.setNotificationChannelAsync(ALERT_CHANNEL, {
        name: "Air-quality alerts",
        description: "Warnings when the air ahead on your trip is poor",
        importance: AndroidImportance.HIGH,
        vibrationPattern: [0, 200, 120, 200],
        lightColor: "#0e7490",
      });
    }
    const current = await Notifications.getPermissionsAsync();
    const status = current.granted ? current.status : (await Notifications.requestPermissionsAsync()).status;
    return status === "granted";
  })();
  return ready;
}

export function alertTitle(a: Pick<PollutionAlert, "kind">): string {
  return a.kind === "upcoming-zone" ? "Poor air ahead" : a.kind === "escalation" ? "Air is getting worse" : "Poor air here";
}

export async function notifyAlert(alert: PollutionAlert): Promise<void> {
  if (!(await prepareNotifications())) return;
  await Notifications.scheduleNotificationAsync({
    content: {
      title: `${alertTitle(alert)} · ${alert.zoneName}`,
      body: `AQI ${alert.aqi} (${getAqiBand(alert.aqi).category}). ${getAqiBand(alert.aqi).advice} Open Aura for a cleaner route.`,
      data: { alertId: alert.id, tripId: alert.tripId, zoneId: alert.zoneId },
      ...(Platform.OS === "android" ? { channelId: ALERT_CHANNEL } : {}),
    },
    trigger: null,
  });
}
