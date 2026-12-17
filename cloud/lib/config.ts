/**
 * Stage configuration from CDK context (cdk.json → context.stages.<stage>, or
 * `-c stage=<name>`). Non-secret settings only: no account ids, keys or tokens.
 */
import type { App } from "aws-cdk-lib";

export interface StageConfig {
  stage: string;
  region: string;
  /** The deployed dashboard (CloudFront) origin, allowed by CORS. */
  webUrl: string;
  devOrigins: string[];
  /** Existing /infra stack tables the backend reads (zone baselines, dashboard scenarios). */
  zonesTableName: string;
  scenariosTableName: string;
  baselineProvenance: "demo" | "verified";
  routing: "amazon-location" | "demo-zone-graph";
  apnsPlatformArnSandbox: string;
  apnsPlatformArnProduction: string;
  /** SNS platform application for Firebase Cloud Messaging (Android app); see cloud/README.md. */
  fcmPlatformArn: string;
  alarmEmail: string;
  /** Existing S3 bucket that receives Lambda bundles and templates (no CDK bootstrap needed). */
  assetsBucket: string;
  logRetentionDays: number;
  locationRetentionDays: number;
  /**
   * Put CloudFront in front of the website. New AWS accounts can need a one-off
   * verification (AWS Support) before creating distributions; until then the
   * site is served straight from the Lambda function URL (HTTPS, streaming).
   */
  webCdn: boolean;
}

export function stageConfig(app: App): StageConfig {
  const stage = (app.node.tryGetContext("stage") as string) ?? "dev";
  const stages = (app.node.tryGetContext("stages") ?? {}) as Record<string, Partial<StageConfig>>;
  const raw = stages[stage];
  if (!raw) throw new Error(`No configuration for stage "${stage}" in cdk.json context.stages`);
  // Account-specific and personal values stay out of the repo: "{account}" in names is
  // filled from AWS_ACCOUNT_ID, and the alarm email comes from AEROSCOPE_ALARM_EMAIL
  // (both exported by scripts/deploy.sh from the git-ignored cloud/.deploy.env).
  const account = process.env.AWS_ACCOUNT_ID ?? process.env.CDK_DEFAULT_ACCOUNT ?? "";
  if (raw.assetsBucket?.includes("{account}")) {
    if (!account) throw new Error("assetsBucket uses {account}: set AWS_ACCOUNT_ID (scripts/deploy.sh does this)");
    raw.assetsBucket = raw.assetsBucket.replace("{account}", account);
  }
  if (!raw.alarmEmail && process.env.AEROSCOPE_ALARM_EMAIL) raw.alarmEmail = process.env.AEROSCOPE_ALARM_EMAIL;
  const required = ["region", "webUrl", "assetsBucket"] as const;
  for (const key of required) if (!raw[key]) throw new Error(`stages.${stage}.${key} is required`);
  return {
    stage,
    region: raw.region!,
    webUrl: raw.webUrl!.replace(/\/$/, ""),
    devOrigins: raw.devOrigins ?? [],
    zonesTableName: raw.zonesTableName ?? "",
    scenariosTableName: raw.scenariosTableName ?? "",
    baselineProvenance: raw.baselineProvenance === "verified" ? "verified" : "demo",
    routing: raw.routing === "amazon-location" ? "amazon-location" : "demo-zone-graph",
    apnsPlatformArnSandbox: raw.apnsPlatformArnSandbox ?? "",
    apnsPlatformArnProduction: raw.apnsPlatformArnProduction ?? "",
    fcmPlatformArn: raw.fcmPlatformArn ?? "",
    alarmEmail: raw.alarmEmail ?? "",
    assetsBucket: raw.assetsBucket!,
    logRetentionDays: raw.logRetentionDays ?? 14,
    locationRetentionDays: raw.locationRetentionDays ?? 30,
    webCdn: raw.webCdn ?? true,
  };
}
