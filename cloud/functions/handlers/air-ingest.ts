/**
 * Scheduled ingestion (EventBridge rule, every 30 minutes):
 *
 *   SSM Parameter Store (API keys, SecureString)
 *     → OpenAQ (CPCB/DPCC reference stations) + data.gov.in (CPCB) + Open-Meteo (CAMS model, weather)
 *       + NASA FIRMS (satellite fire detections)
 *     → quality gates + station→zone fusion (lib/live-data)
 *     → S3 archive (one JSON per run, lifecycle-expired)  +  DynamoDB AirSnapshots (LATEST + compact history)
 *     → CloudWatch metrics (measured zones, stations, source failures, data age)
 *
 * Every API Lambda then reads LATEST, so trip evaluation, alerts, route
 * scoring and the dashboard all use the same real-world values.
 */
import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { GetParametersCommand, SSMClient } from "@aws-sdk/client-ssm";
import { buildLiveSnapshot, NoLiveDataError, type LiveSourceKeys } from "../../../lib/live-data/snapshot";
import type { LiveSnapshot } from "../../../types/live";
import { DynamoAirRepo, DynamoCallBudget } from "../repo/dynamo";
import { log, metric } from "../shared/log";

const ssm = new SSMClient({});
const s3 = new S3Client({});

const env = (name: string) => process.env[name]?.trim() || "";

let keyCache: { at: number; keys: LiveSourceKeys } | null = null;

/** API keys live in SSM as SecureStrings; a missing parameter just disables that source. */
async function loadKeys(): Promise<LiveSourceKeys> {
  if (keyCache && Date.now() - keyCache.at < 15 * 60_000) return keyCache.keys;
  const names = { openaq: env("OPENAQ_KEY_PARAM"), dataGovIn: env("DATA_GOV_IN_KEY_PARAM"), firms: env("FIRMS_KEY_PARAM") };
  const wanted = Object.values(names).filter(Boolean);
  const keys: LiveSourceKeys = {};
  if (wanted.length > 0) {
    const res = await ssm.send(new GetParametersCommand({ Names: wanted, WithDecryption: true }));
    const value = (n: string) => res.Parameters?.find((p) => p.Name === n)?.Value?.trim() || undefined;
    keys.openaq = names.openaq ? value(names.openaq) : undefined;
    keys.dataGovIn = names.dataGovIn ? value(names.dataGovIn) : undefined;
    keys.firms = names.firms ? value(names.firms) : undefined;
    for (const missing of res.InvalidParameters ?? []) log.warn("API key parameter not found; source disabled", { parameter: missing });
  }
  keyCache = { at: Date.now(), keys };
  return keys;
}

function archiveKey(snapshot: LiveSnapshot): string {
  const t = snapshot.generatedAt; // 2026-11-29T04:30:00.000Z
  return `snapshots/${t.slice(0, 4)}/${t.slice(5, 7)}/${t.slice(8, 10)}/${t.slice(11, 13)}${t.slice(14, 16)}.json`;
}

export async function handler(): Promise<{ generatedAt: string; measuredZones: number; stations: number }> {
  const started = Date.now();
  let snapshot: LiveSnapshot;
  try {
    // Every provider call is charged to a DynamoDB-backed budget (lib/live-data/budget.ts).
    snapshot = await buildLiveSnapshot({ keys: await loadKeys(), pipeline: "aws", budget: new DynamoCallBudget(env("AIR_TABLE")) });
  } catch (err) {
    metric("IngestFailures");
    if (err instanceof NoLiveDataError) log.error("No live source succeeded; keeping the previous snapshot", { sources: err.sources });
    throw err; // Lambda Errors + the freshness alarm make this visible.
  }

  const bucket = env("ARCHIVE_BUCKET");
  await Promise.all([
    new DynamoAirRepo(env("AIR_TABLE")).put(snapshot, Number(env("AIR_HISTORY_DAYS") || 7)),
    bucket
      ? s3.send(
          new PutObjectCommand({
            Bucket: bucket,
            Key: archiveKey(snapshot),
            Body: JSON.stringify(snapshot),
            ContentType: "application/json",
          }),
        )
      : Promise.resolve(),
  ]);

  const oldest = snapshot.zones.filter((z) => z.kind === "measured").map((z) => Date.parse(z.observedAt));
  metric("IngestSuccess");
  metric("MeasuredZones", snapshot.measuredZones);
  metric("StationsUsed", snapshot.stations.length);
  metric("IngestDurationMs", Date.now() - started, {}, "Milliseconds");
  if (oldest.length > 0) metric("MeasuredDataAgeMinutes", Math.round((Date.now() - Math.min(...oldest)) / 60_000), {}, "None");
  for (const s of snapshot.sources) if (!s.ok) metric("SourceUnavailable", 1, { Source: s.id });

  log.info("Live snapshot stored", {
    generatedAt: snapshot.generatedAt,
    measuredZones: snapshot.measuredZones,
    stations: snapshot.stations.length,
    sources: snapshot.sources.map((s) => ({ id: s.id, ok: s.ok, count: s.count, error: s.error })),
  });
  return { generatedAt: snapshot.generatedAt, measuredZones: snapshot.measuredZones, stations: snapshot.stations.length };
}
