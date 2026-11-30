/**
 * NASA FIRMS: near-real-time satellite fire detections (VIIRS on Suomi-NPP and
 * NOAA-20, 375 m). Free MAP_KEY: https://firms.modaps.eosdis.nasa.gov/api/map_key/
 *
 * Counts detections in the upwind region (crop-residue burning in Punjab and
 * Haryana) and lists the strongest ones near the city (landfill and waste fires).
 * These are thermal anomalies seen from orbit — evidence of burning, not a
 * measurement of its contribution to Delhi's PM2.5.
 */
import { distanceKm } from "../../geo";
import type { FireDetection, FireSummary } from "../../../types/live";
import type { CityConfig } from "../city";
import { type FetchFn, SourceError } from "../http";

export const FIRMS_API = "https://firms.modaps.eosdis.nasa.gov/api/area/csv";
const PRODUCTS = ["VIIRS_SNPP_NRT", "VIIRS_NOAA20_NRT"] as const;
const NEAR_CITY_KM = 50;
const NEAR_CITY_MAX = 60;

/** "2026-11-29" + "0812" (UTC) → ISO. */
const isoTime = (date: string, hhmm: string) => {
  const t = hhmm.padStart(4, "0");
  const d = Date.parse(`${date}T${t.slice(0, 2)}:${t.slice(2)}:00Z`);
  return Number.isFinite(d) ? new Date(d).toISOString() : null;
};

const CONFIDENCE: Record<string, FireDetection["confidence"]> = { l: "low", n: "nominal", h: "high", low: "low", nominal: "nominal", high: "high" };

export function parseFirmsCsv(csv: string): FireDetection[] {
  const lines = csv.trim().split(/\r?\n/);
  const header = lines[0]?.split(",") ?? [];
  const col = (name: string) => header.indexOf(name);
  const [iLat, iLon, iDate, iTime, iFrp, iConf] = ["latitude", "longitude", "acq_date", "acq_time", "frp", "confidence"].map(col);
  if (iLat < 0 || iLon < 0 || iDate < 0 || iTime < 0) throw new SourceError(`unexpected FIRMS response: ${lines[0]?.slice(0, 80) ?? "empty"}`);
  const out: FireDetection[] = [];
  for (const line of lines.slice(1)) {
    const c = line.split(",");
    const lat = Number(c[iLat]);
    const lon = Number(c[iLon]);
    const detectedAt = isoTime(c[iDate], c[iTime]);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || !detectedAt) continue;
    const confidence = CONFIDENCE[(c[iConf] ?? "n").trim().toLowerCase()] ?? "nominal";
    if (confidence === "low") continue; // low-confidence VIIRS pixels are often false positives
    out.push({ lat, lon, frp: Number(c[iFrp]) || 0, detectedAt, confidence });
  }
  return out;
}

export async function fetchFires(mapKey: string, city: CityConfig, fetchFn: FetchFn, now: Date = new Date()): Promise<FireSummary> {
  const r = city.fireRegion;
  const area = `${r.minLon},${r.minLat},${r.maxLon},${r.maxLat}`;
  const all: FireDetection[] = [];
  let failures = 0;
  for (const product of PRODUCTS) {
    try {
      const res = await fetchFn(`${FIRMS_API}/${encodeURIComponent(mapKey)}/${product}/${area}/1`, { signal: AbortSignal.timeout(20_000) });
      if (!res.ok) throw new SourceError(`HTTP ${res.status}`, res.status);
      all.push(...parseFirmsCsv(await res.text()));
    } catch (err) {
      failures++;
      if (failures === PRODUCTS.length) throw err;
    }
  }
  const windowMs = 24 * 3600_000;
  const recent = all.filter((f) => now.getTime() - Date.parse(f.detectedAt) <= windowMs);
  const near = recent
    .map((f) => ({ f, d: distanceKm(city.centre, f) }))
    .filter((x) => x.d <= NEAR_CITY_KM)
    .sort((a, b) => b.f.frp - a.f.frp)
    .map((x) => x.f);
  return {
    regionCount: recent.length,
    nearCityCount: near.length,
    windowHours: 24,
    nearCity: near.slice(0, NEAR_CITY_MAX),
    regionLabel: r.label,
  };
}
