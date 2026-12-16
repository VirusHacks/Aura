/**
 * Turns a live snapshot (or a recorded history point, or the synthetic demo)
 * into what the Mumbai map shows per zone: a value per metric plus an honest
 * provenance label. Pure functions, shared by the scene, the panels and tests.
 *
 * Rules
 * - A zone without a value is UNAVAILABLE and is drawn hatched grey: missing
 *   data is never shown as clean air.
 * - Values come from hourly concentrations, not the 24-hour averages the
 *   official Indian AQI uses, so every AQI here is labelled "indicative".
 * - A snapshot for another city is rejected outright.
 */
import { aqiFromConcentrations, getAqiBand, subIndex } from "../aqi";
import type { ContributingStation, LiveForecastPoint, LiveHistoryPoint, LiveSnapshot, LiveValueKind, StationObservation } from "../../types/live";

export type Provenance = "OBSERVED" | "ESTIMATED" | "MODELLED" | "CACHED" | "UNAVAILABLE" | "DEMO";
export type AirMetric = "aqi" | "pm25" | "pm10" | "no2";

export const METRIC_LABEL: Record<AirMetric, string> = { aqi: "AQI", pm25: "PM2.5", pm10: "PM10", no2: "NO₂" };
export const METRIC_UNIT: Record<AirMetric, string> = { aqi: "", pm25: "µg/m³", pm10: "µg/m³", no2: "µg/m³" };

export const PROVENANCE_INFO: Record<Provenance, { label: string; color: string; detail: string }> = {
  OBSERVED: { label: "Observed", color: "#2b7a4b", detail: "A reference monitoring station within 2 km reported in the last 3 hours." },
  ESTIMATED: { label: "Estimated", color: "#3b6fb6", detail: "Interpolated (inverse-distance) from stations 2–6 km away." },
  MODELLED: { label: "Modelled", color: "#8a5cc2", detail: "No fresh station nearby: CAMS atmospheric model (~45 km grid), not a measurement." },
  CACHED: { label: "Cached", color: "#9a7b2f", detail: "The latest snapshot is older than 90 minutes; values may have changed." },
  UNAVAILABLE: { label: "Unavailable", color: "#7c7c7c", detail: "No observation, estimate or model value. Not shown as clean air." },
  DEMO: { label: "Demo", color: "#c2410c", detail: "Synthetic values for trying the interface. Not measurements." },
};

/** Station within this distance → OBSERVED, farther (up to the fusion radius) → ESTIMATED. */
export const OBSERVED_RADIUS_KM = 2;
/** A snapshot older than this is labelled CACHED. */
export const STALE_AFTER_MS = 90 * 60_000;

export interface ZoneAir {
  zoneId: string;
  provenance: Provenance;
  /** What the provenance rests on, in a sentence. */
  basis: string;
  aqi: number | null;
  pm25: number | null;
  pm10: number | null;
  /** NO₂ concentration from the CAMS model (µg/m³): always modelled. */
  no2: number | null;
  dominant: "PM2.5" | "PM10" | null;
  observedAt: string | null;
  stations: ContributingStation[];
  forecast: LiveForecastPoint[];
  /** True for every value here: hourly concentrations, not the official 24-h average. */
  indicative: boolean;
}

const unavailable = (zoneId: string, basis: string): ZoneAir => ({
  zoneId,
  provenance: "UNAVAILABLE",
  basis,
  aqi: null,
  pm25: null,
  pm10: null,
  no2: null,
  dominant: null,
  observedAt: null,
  stations: [],
  forecast: [],
  indicative: false,
});

function provenanceFor(kind: LiveValueKind, stations: readonly { distanceKm: number }[]): Provenance {
  if (kind === "modelled") return "MODELLED";
  const nearest = Math.min(...stations.map((s) => s.distanceKm));
  return nearest <= OBSERVED_RADIUS_KM ? "OBSERVED" : "ESTIMATED";
}

function basisFor(p: Provenance, stations: readonly ContributingStation[]): string {
  if (p === "MODELLED") return PROVENANCE_INFO.MODELLED.detail;
  const n = stations.length;
  const nearest = stations.length ? Math.min(...stations.map((s) => s.distanceKm)) : 0;
  return `${n} station${n === 1 ? "" : "s"}, nearest ${nearest.toFixed(1)} km`;
}

/** Zone values from a live snapshot. `now` decides whether the snapshot counts as cached. */
export function zonesFromSnapshot(snapshot: LiveSnapshot | null, zoneIds: readonly string[], now: Date, city = "mumbai"): Record<string, ZoneAir> {
  const out: Record<string, ZoneAir> = {};
  if (!snapshot || snapshot.city !== city) {
    const why = snapshot ? `Snapshot belongs to ${snapshot.city}, not ${city}` : "No live snapshot loaded";
    for (const id of zoneIds) out[id] = unavailable(id, why);
    return out;
  }
  const stale = now.getTime() - Date.parse(snapshot.generatedAt) > STALE_AFTER_MS;
  const byId = new Map(snapshot.zones.map((z) => [z.zoneId, z]));
  for (const id of zoneIds) {
    const z = byId.get(id);
    if (!z || !Number.isFinite(z.aqi)) {
      out[id] = unavailable(id, "No station or model value for this zone in the latest snapshot");
      continue;
    }
    const p = provenanceFor(z.kind, z.stations);
    out[id] = {
      zoneId: id,
      provenance: stale ? "CACHED" : p,
      basis: stale ? `${PROVENANCE_INFO[p].label} at ${snapshot.generatedAt}; ${basisFor(p, z.stations)}` : basisFor(p, z.stations),
      aqi: z.aqi,
      pm25: z.pm25,
      pm10: z.pm10,
      no2: z.gases?.no2 ?? null,
      dominant: z.dominant,
      observedAt: z.observedAt,
      stations: z.stations,
      forecast: z.forecast,
      indicative: true,
    };
  }
  return out;
}

/** Zone values from a recorded history point (compact: no stations, no gases). */
export function zonesFromHistory(point: LiveHistoryPoint | null, zoneIds: readonly string[]): Record<string, ZoneAir> {
  const out: Record<string, ZoneAir> = {};
  for (const id of zoneIds) {
    const z = point?.zones[id];
    if (!point || !z) {
      out[id] = unavailable(id, point ? "Not recorded at this time" : "No recorded history");
      continue;
    }
    out[id] = {
      zoneId: id,
      provenance: z.kind === "modelled" ? "MODELLED" : "ESTIMATED",
      basis: `Recorded ${point.time} (${z.kind === "modelled" ? "model" : "stations"}; station distances not kept in history)`,
      aqi: z.aqi,
      pm25: z.pm25,
      pm10: z.pm10,
      no2: null,
      dominant: subIndex("PM2.5", z.pm25) >= subIndex("PM10", z.pm10) ? "PM2.5" : "PM10",
      observedAt: point.time,
      stations: [],
      forecast: [],
      indicative: true,
    };
  }
  return out;
}

/**
 * Synthetic demo field: smooth, deterministic, clearly not data. Exists so the
 * interface can be tried before any provider key is configured.
 */
// Demo shape only: forest cleaner, the eastern industrial belt dirtier. Not data.
const DEMO_REGION_FACTOR: Record<string, number> = { green: 0.45, "eastern-industrial": 1.25 };

export function demoZones(zones: readonly { id: string; lat: number; lon: number; region?: string }[], intensity: number, t: Date): Record<string, ZoneAir> {
  const out: Record<string, ZoneAir> = {};
  const hour = t.getUTCHours() + 5.5;
  const diurnal = 1 + 0.18 * Math.cos(((hour - 8) / 24) * 2 * Math.PI) + 0.12 * Math.cos(((hour - 21) / 24) * 2 * Math.PI);
  for (const z of zones) {
    const wave = Math.sin(z.lat * 41 + z.lon * 13) * 0.5 + Math.cos(z.lon * 37 - z.lat * 7) * 0.5;
    const inland = Math.max(0, (z.lon - 72.82) / 0.12); // farther from the western sea breeze
    const regional = DEMO_REGION_FACTOR[z.region ?? ""] ?? 1;
    const pm25 = Math.max(8, (34 + 26 * wave + 30 * inland) * diurnal * intensity * regional);
    const pm10 = pm25 * 1.9;
    const aqi = Math.max(subIndex("PM2.5", pm25), subIndex("PM10", pm10));
    out[z.id] = {
      zoneId: z.id,
      provenance: "DEMO",
      basis: PROVENANCE_INFO.DEMO.detail,
      aqi,
      pm25: Math.round(pm25),
      pm10: Math.round(pm10),
      no2: Math.round(18 + 22 * inland * intensity + 6 * wave),
      dominant: subIndex("PM2.5", pm25) >= subIndex("PM10", pm10) ? "PM2.5" : "PM10",
      observedAt: t.toISOString(),
      stations: [],
      forecast: [],
      indicative: true,
    };
  }
  return out;
}

/** CPCB NO₂ breakpoints (24-h, µg/m³) → sub-index. Applied to hourly model values, so indicative only. */
const NO2_BREAKPOINTS: readonly [number, number, number, number][] = [
  [0, 40, 0, 50],
  [41, 80, 51, 100],
  [81, 180, 101, 200],
  [181, 280, 201, 300],
  [281, 400, 301, 400],
  [401, 800, 401, 500],
];

export function no2SubIndex(c: number): number {
  const v = Math.max(0, Math.round(c));
  for (const [cLo, cHi, iLo, iHi] of NO2_BREAKPOINTS) if (v <= cHi) return Math.round(iLo + ((iHi - iLo) * (v - cLo)) / (cHi - cLo));
  return 500;
}

/** Value on the AQI colour scale (0–500) for a metric, or null when the zone has none. */
export function metricIndex(z: ZoneAir, metric: AirMetric): number | null {
  switch (metric) {
    case "aqi":
      return z.aqi;
    case "pm25":
      return z.pm25 === null ? null : subIndex("PM2.5", z.pm25);
    case "pm10":
      return z.pm10 === null ? null : subIndex("PM10", z.pm10);
    case "no2":
      return z.no2 === null ? null : no2SubIndex(z.no2);
  }
}

/** Display value for a metric (concentration for pollutants). */
export function metricValue(z: ZoneAir, metric: AirMetric): number | null {
  const v = metric === "aqi" ? z.aqi : metric === "pm25" ? z.pm25 : metric === "pm10" ? z.pm10 : z.no2;
  return v === null ? null : Math.round(v);
}

export interface CityKpis {
  /** Mean AQI over zones that have a value (not population-weighted). */
  avgAqi: number | null;
  zonesWithData: number;
  zoneCount: number;
  /** Zones at Poor (AQI > 200) or worse. */
  highZones: number;
  avgPm25: number | null;
  /** Count per provenance label. */
  byProvenance: Record<Provenance, number>;
}

export function cityKpis(zones: Record<string, ZoneAir>): CityKpis {
  const all = Object.values(zones);
  const withAqi = all.filter((z) => z.aqi !== null);
  const withPm = all.filter((z) => z.pm25 !== null);
  const byProvenance = { OBSERVED: 0, ESTIMATED: 0, MODELLED: 0, CACHED: 0, UNAVAILABLE: 0, DEMO: 0 } satisfies Record<Provenance, number>;
  for (const z of all) byProvenance[z.provenance]++;
  return {
    avgAqi: withAqi.length ? Math.round(withAqi.reduce((a, z) => a + z.aqi!, 0) / withAqi.length) : null,
    zonesWithData: withAqi.length,
    zoneCount: all.length,
    highZones: withAqi.filter((z) => getAqiBand(z.aqi!).min > 200).length,
    avgPm25: withPm.length ? Math.round(withPm.reduce((a, z) => a + z.pm25!, 0) / withPm.length) : null,
    byProvenance,
  };
}

/** A station's own indicative AQI from whichever PM values it reports. */
export function stationAqi(s: Pick<StationObservation, "pm25" | "pm10">): number | null {
  if (s.pm25 !== undefined && s.pm10 !== undefined) return aqiFromConcentrations(s.pm25, s.pm10);
  if (s.pm25 !== undefined) return subIndex("PM2.5", s.pm25);
  if (s.pm10 !== undefined) return subIndex("PM10", s.pm10);
  return null;
}
