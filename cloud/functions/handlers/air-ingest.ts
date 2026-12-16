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
import { CITY_IDS, type CityId } from "../../../lib/cities/registry";
import { CITY_CONFIGS } from "../../../lib/live-data/city";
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

/** Delhi keeps the original archive layout; every other city gets its own prefix under snapshots/ (same lifecycle rule). */
function archiveKey(snapshot: LiveSnapshot): string {
  const t = snapshot.generatedAt; // 2026-11-29T04:30:00.000Z
  const city = snapshot.city === "delhi" ? "" : `${snapshot.city}/`;
  return `snapshots/${city}${t.slice(0, 4)}/${t.slice(5, 7)}/${t.slice(8, 10)}/${t.slice(11, 13)}${t.slice(14, 16)}.json`;
}

/** Cities to ingest: INGEST_CITIES (comma-separated) or every supported city. */
function ingestCities(): CityId[] {
  const wanted = env("INGEST_CITIES")
    .split(",")
    .map((c) => c.trim().toLowerCase())
    .filter(Boolean);
  return wanted.length ? CITY_IDS.filter((c) => wanted.includes(c)) : [...CITY_IDS];
}

interface CityResult {
  city: CityId;
  generatedAt: string;
  measuredZones: number;
  stations: number;
}

/**
 * Runs every city independently: one city's provider outage leaves the other
 * cities' snapshots intact. The run fails (and alarms) only if every city failed.
 */
export async function handler(): Promise<{ cities: CityResult[]; failed: CityId[] }> {
  const keys = await loadKeys();
  const results: CityResult[] = [];
  const failed: CityId[] = [];
  // Concurrently, so adding a city does not push the run past the Lambda timeout.
  const cities = ingestCities();
  const settled = await Promise.allSettled(cities.map((city) => ingestCity(city, keys)));
  settled.forEach((r, i) => {
    if (r.status === "fulfilled") results.push(r.value);
    else {
      failed.push(cities[i]);
      log.error("City ingestion failed", { city: cities[i], error: r.reason instanceof Error ? r.reason.message : String(r.reason) });
    }
  });
  if (results.length === 0) throw new Error(`Ingestion failed for every city (${failed.join(", ")})`);
  return { cities: results, failed };
}

async function ingestCity(cityId: CityId, keys: LiveSourceKeys): Promise<CityResult> {
  const started = Date.now();
  // Delhi's metrics keep their original (dimensionless) names so the existing alarms keep working.
  const cityDims: Record<string, string> = cityId === "delhi" ? {} : { City: cityId };
  let snapshot: LiveSnapshot;
  try {
    // Every provider call is charged to a DynamoDB-backed budget (lib/live-data/budget.ts), shared by all cities.
    snapshot = await buildLiveSnapshot({ keys, pipeline: "aws", budget: new DynamoCallBudget(env("AIR_TABLE")), city: CITY_CONFIGS[cityId] });
  } catch (err) {
    metric("IngestFailures", 1, cityDims);
    if (err instanceof NoLiveDataError) log.error("No live source succeeded; keeping the previous snapshot", { city: cityId, sources: err.sources });
    throw err; // Lambda Errors + the freshness alarm make this visible.
  }

  const bucket = env("ARCHIVE_BUCKET");
  await Promise.all([
    new DynamoAirRepo(env("AIR_TABLE"), cityId).put(snapshot, Number(env("AIR_HISTORY_DAYS") || 7)),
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
  metric("IngestSuccess", 1, cityDims);
  metric("MeasuredZones", snapshot.measuredZones, cityDims);
  metric("StationsUsed", snapshot.stations.length, cityDims);
  metric("IngestDurationMs", Date.now() - started, cityDims, "Milliseconds");
  if (oldest.length > 0) metric("MeasuredDataAgeMinutes", Math.round((Date.now() - Math.min(...oldest)) / 60_000), cityDims, "None");
  for (const s of snapshot.sources) if (!s.ok) metric("SourceUnavailable", 1, { Source: s.id, ...cityDims });

  log.info("Live snapshot stored", {
    city: cityId,
    generatedAt: snapshot.generatedAt,
    measuredZones: snapshot.measuredZones,
    stations: snapshot.stations.length,
    sources: snapshot.sources.map((s) => ({ id: s.id, ok: s.ok, count: s.count, error: s.error })),
  });
  return { city: cityId, generatedAt: snapshot.generatedAt, measuredZones: snapshot.measuredZones, stations: snapshot.stations.length };
}
