/**
 * OpenAQ v3: hourly observations from Delhi's reference-grade monitoring
 * stations (CPCB / DPCC continuous ambient air-quality stations, re-published
 * by OpenAQ with coordinates and units). Free API key, sent as `X-API-Key`.
 *
 * Only `monitor=true` (reference-grade) locations are used; low-cost sensors
 * are excluded so every "measured" value comes from a regulatory station.
 * Docs: https://docs.openaq.org/resources/locations, /resources/latest
 */
import type { StationObservation } from "../../../types/live";
import { type FetchFn, getJson, isFiniteNumber, mapLimit } from "../http";
import { type CityConfig, DELHI } from "../city";
import { plausiblePm } from "../quality";

export const OPENAQ_API = "https://api.openaq.org/v3";

interface OaqSensor {
  id: number;
  parameter?: { name?: string; units?: string };
}
interface OaqLocation {
  id: number;
  name?: string;
  locality?: string | null;
  isMonitor?: boolean;
  isMobile?: boolean;
  coordinates?: { latitude?: number; longitude?: number };
  sensors?: OaqSensor[];
  datetimeLast?: { utc?: string } | null;
}
interface OaqLatest {
  sensorsId: number;
  value: number;
  datetime?: { utc?: string };
}

/** A location must have reported within this window to be worth querying. */
const MAX_LOCATION_AGE_MS = 6 * 3600_000;

export async function fetchOpenAqStations(apiKey: string, fetchFn: FetchFn, now: Date = new Date(), city: CityConfig = DELHI): Promise<StationObservation[]> {
  const headers = { "X-API-Key": apiKey };
  const b = city.bbox;
  const bbox = `${b.minLon},${b.minLat},${b.maxLon},${b.maxLat}`;
  const params = new URLSearchParams({ bbox, monitor: "true", limit: "1000" });
  const { results } = await getJson<{ results?: OaqLocation[] }>(fetchFn, `${OPENAQ_API}/locations?${params}`, { headers });

  const candidates = (results ?? []).filter((l) => {
    const last = l.datetimeLast?.utc ? Date.parse(l.datetimeLast.utc) : NaN;
    return (
      l.isMonitor !== false &&
      !l.isMobile &&
      isFiniteNumber(l.coordinates?.latitude) &&
      isFiniteNumber(l.coordinates?.longitude) &&
      Number.isFinite(last) &&
      now.getTime() - last <= MAX_LOCATION_AGE_MS &&
      (l.sensors ?? []).some((s) => s.parameter?.name === "pm25" || s.parameter?.name === "pm10")
    );
  });

  // OpenAQ allows 60 requests/minute on the free tier; Delhi has ~40 monitors.
  const latest = await mapLimit(candidates, 4, (l) =>
    getJson<{ results?: OaqLatest[] }>(fetchFn, `${OPENAQ_API}/locations/${l.id}/latest`, { headers }),
  );

  const stations: StationObservation[] = [];
  candidates.forEach((loc, i) => {
    const rows = latest[i]?.results ?? [];
    const param = new Map((loc.sensors ?? []).map((s) => [s.id, s.parameter?.name]));
    // Stations often carry several sensors per pollutant (retired ones keep years-old
    // values), so keep only the newest recent reading for each pollutant.
    const newest: Partial<Record<"pm25" | "pm10", { value: number; t: number }>> = {};
    for (const r of rows) {
      const name = param.get(r.sensorsId);
      const t = r.datetime?.utc ? Date.parse(r.datetime.utc) : NaN;
      if ((name !== "pm25" && name !== "pm10") || !Number.isFinite(t) || !isFiniteNumber(r.value) || !plausiblePm(r.value)) continue;
      if (now.getTime() - t > MAX_LOCATION_AGE_MS) continue;
      if (!newest[name] || t > newest[name]!.t) newest[name] = { value: r.value, t };
    }
    const pm25 = newest.pm25?.value;
    const pm10 = newest.pm10?.value;
    const times = [newest.pm25?.t, newest.pm10?.t].filter((t): t is number => t !== undefined);
    if (times.length === 0) return;
    const observedAt = new Date(Math.min(...times)).toISOString();
    stations.push({
      id: `openaq:${loc.id}`,
      name: loc.name ?? loc.locality ?? `OpenAQ ${loc.id}`,
      source: "openaq",
      lat: loc.coordinates!.latitude!,
      lon: loc.coordinates!.longitude!,
      pm25,
      pm10,
      observedAt,
    });
  });
  return stations;
}
