/**
 * Push delivery through Amazon SNS mobile push: APNs for the watch and iPhone,
 * Firebase Cloud Messaging (HTTP v1) for the Android app. Works only once an
 * SNS platform application exists (see cloud/README.md, "Push notifications");
 * without one, registrations are stored as `push-not-configured` and alerts
 * reach the apps while they are open.
 */
import {
  CreatePlatformEndpointCommand,
  PublishCommand,
  SetEndpointAttributesCommand,
  SNSClient,
} from "@aws-sdk/client-sns";
import type { PollutionAlert } from "../../../types/api";

import type { DeviceRecord } from "../repo/types";

export type PushTarget = Pick<DeviceRecord, "platform" | "environment">;

export type PushResult = { ok: true; messageId: string } | { ok: false; disabled: boolean; reason: string };

export interface PushSender {
  /** Creates (or returns the existing) endpoint for a device token and makes sure it is enabled. */
  ensureEndpoint(platformApplicationArn: string, token: string, existingArn: string | null): Promise<string>;
  send(endpointArn: string, target: PushTarget, alert: PollutionAlert): Promise<PushResult>;
}

/** Short, actionable text with the zone name only — never coordinates. */
function pushText(alert: PollutionAlert) {
  const title = alert.kind === "upcoming-zone" ? "Poor air ahead" : alert.kind === "escalation" ? "Air getting worse" : "Poor air here";
  return { title, body: `${alert.zoneName} · AQI ${alert.aqi}${alert.isDemo ? " · DEMO" : ""}` };
}

/** The Android app's notification channel (mobile/src/state/notify.ts). */
export const ANDROID_ALERT_CHANNEL = "air-alerts";

/** FCM HTTP v1 message for the Android app. Data values must be strings. */
export function fcmPayload(alert: PollutionAlert) {
  return {
    fcmV1Message: {
      message: {
        notification: pushText(alert),
        data: { alertId: alert.id, tripId: alert.tripId ?? "", zoneId: alert.zoneId, zoneName: alert.zoneName, aqi: String(alert.aqi), kind: alert.kind },
        android: { priority: "high", notification: { channel_id: ANDROID_ALERT_CHANNEL, color: "#0e7490", tag: `aqi-${alert.zoneId}` } },
      },
    },
  };
}

export function apnsPayload(alert: PollutionAlert) {
  return {
    aps: {
      alert: pushText(alert),
      sound: "default",
      category: "AQI_ALERT",
      "thread-id": "aqi",
    },
    aeroscopeAlert: { ...alert, userId: undefined },
  };
}

export class SnsPushSender implements PushSender {
  constructor(private readonly client = new SNSClient({ maxAttempts: 2 })) {}

  async ensureEndpoint(platformApplicationArn: string, token: string, existingArn: string | null): Promise<string> {
    if (existingArn) {
      await this.client.send(new SetEndpointAttributesCommand({ EndpointArn: existingArn, Attributes: { Token: token, Enabled: "true" } }));
      return existingArn;
    }
    const res = await this.client.send(new CreatePlatformEndpointCommand({ PlatformApplicationArn: platformApplicationArn, Token: token }));
    if (!res.EndpointArn) throw new Error("SNS returned no endpoint");
    await this.client.send(new SetEndpointAttributesCommand({ EndpointArn: res.EndpointArn, Attributes: { Enabled: "true" } }));
    return res.EndpointArn;
  }

  async send(endpointArn: string, target: PushTarget, alert: PollutionAlert): Promise<PushResult> {
    const fallback = `${alert.zoneName} · AQI ${alert.aqi}`;
    const command =
      target.platform === "android"
        ? new PublishCommand({ TargetArn: endpointArn, MessageStructure: "json", Message: JSON.stringify({ default: fallback, GCM: JSON.stringify(fcmPayload(alert)) }) })
        : new PublishCommand({
            TargetArn: endpointArn,
            MessageStructure: "json",
            Message: JSON.stringify({ default: fallback, [target.environment === "production" ? "APNS" : "APNS_SANDBOX"]: JSON.stringify(apnsPayload(alert)) }),
            MessageAttributes: {
              "AWS.SNS.MOBILE.APNS.PUSH_TYPE": { DataType: "String", StringValue: "alert" },
              "AWS.SNS.MOBILE.APNS.PRIORITY": { DataType: "String", StringValue: "10" },
            },
          });
    try {
      const res = await this.client.send(command);
      return { ok: true, messageId: res.MessageId ?? "" };
    } catch (err) {
      const name = (err as { name?: string }).name ?? "Error";
      return { ok: false, disabled: name === "EndpointDisabledException" || name === "EndpointDisabled", reason: name };
    }
  }
}
