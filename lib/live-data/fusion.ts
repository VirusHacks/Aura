/**
 * Station → zone fusion.
 *
 * Each zone takes an inverse-distance-squared weighted mean of the fresh
 * reference stations within STATION_RADIUS_KM of its anchor (nearest
 * MAX_STATIONS). With no station in range the zone falls back to the CAMS model
 * value for its grid cell and is labelled "modelled". AQI uses the CPCB
 * PM2.5 / PM10 breakpoints already used across the app (lib/aqi.ts), applied to
 * the latest reported concentrations.
 *
 * The 24 h forecast is the CAMS hourly series scaled by (current zone value ÷
 * current CAMS value) — a simple, transparent bias correction that keeps the
 * model's timing (evening build-up, afternoon mixing) but anchors the level
 * to what the nearby stations are measuring right now.
 */
import { aqiFromConcentrations, subIndex } from "../aqi";
import { distanceKm } from "../geo";
import type { GeoPoint } from "../../types/api";
import type { ContributingStation, LiveForecastPoint, LiveZoneValue, StationObservation } from "../../types/live";
import type { ModelPointResult } from "./sources/open-meteo";

export const STATION_RADIUS_KM = 6;
export const MAX_STATIONS = 4;
/** Below this distance stations are treated as co-located (avoids 1/0 weights). */
const MIN_DISTANCE_KM = 0.5;
/** Bias-correction factor bounds, so one odd station cannot distort the forecast. */
const RATIO_MIN = 0.33;
const RATIO_MAX = 3;
const FORECAST_HOURS = 24;

const round1 = (v: number) => Math.round(v * 10) / 10;

export interface ZoneAnchor {
  id: string;
  geo: GeoPoint;
}

function weightedMean(items: readonly { w: number; v: number | undefined }[]): number | null {
  let sw = 0;
  let sv = 0;
  for (const { w, v } of items) {
    if (v === undefined) continue;
    sw += w;
    sv += w * v;
  }
  return sw > 0 ? sv / sw : null;
}

function forecastFor(model: ModelPointResult | null, pm25Now: number, pm10Now: number): LiveForecastPoint[] {
  if (!model?.current || model.hourly.length === 0) return [];
  const clampRatio = (r: number) => Math.min(RATIO_MAX, Math.max(RATIO_MIN, Number.isFinite(r) ? r : 1));
  const r25 = clampRatio(pm25Now / Math.max(1, model.current.pm25));
  const r10 = clampRatio(pm10Now / Math.max(1, model.current.pm10));
  return model.hourly.slice(0, FORECAST_HOURS).map((p) => {
    const pm25 = round1(p.pm25 * r25);
    const pm10 = round1(p.pm10 * r10);
    return { time: p.time, pm25, aqi: aqiFromConcentrations(pm25, pm10) };
  });
}

export function fuseZone(
  zone: ZoneAnchor,
  stations: readonly StationObservation[],
  model: ModelPointResult | null,
  radiusKm: number = STATION_RADIUS_KM,
): LiveZoneValue | null {
  const near = stations
    .map((s) => ({ s, d: distanceKm(zone.geo, { lat: s.lat, lon: s.lon }) }))
    .filter((x) => x.d <= radiusKm)
    .sort((a, b) => a.d - b.d)
    .slice(0, MAX_STATIONS)
    .map((x) => ({ ...x, w: 1 / Math.max(MIN_DISTANCE_KM, x.d) ** 2 }));

  let pm25 = weightedMean(near.map((x) => ({ w: x.w, v: x.s.pm25 })));
  let pm10 = weightedMean(near.map((x) => ({ w: x.w, v: x.s.pm10 })));
  const modelNow = model?.current ?? null;

  if (pm25 !== null || pm10 !== null) {
    // A station set that reports only one PM size borrows the other from the
    // model's PM10:PM2.5 ratio for this cell (Delhi winter ≈ 1.6–2.0).
    const ratio = modelNow && modelNow.pm25 > 0 ? modelNow.pm10 / modelNow.pm25 : 1.8;
    if (pm25 === null) pm25 = pm10! / ratio;
    if (pm10 === null) pm10 = pm25 * ratio;
    const totalW = near.reduce((a, x) => a + x.w, 0);
    const contributing: ContributingStation[] = near.map((x) => ({
      id: x.s.id,
      name: x.s.name,
      distanceKm: round1(x.d),
      weight: Math.round((x.w / totalW) * 100) / 100,
      aqi: aqiFromConcentrations(x.s.pm25 ?? (x.s.pm10 ?? 0) / ratio, x.s.pm10 ?? (x.s.pm25 ?? 0) * ratio),
      observedAt: x.s.observedAt,
    }));
    const value = zoneValue(zone.id, "measured", pm25, pm10, contributing, model);
    const gasKeys = ["no2", "so2", "co", "o3", "nh3"] as const;
    const sub: LiveZoneValue["stationSubIndex"] = {};
    for (const g of gasKeys) {
      const v = weightedMean(near.map((x) => ({ w: x.w, v: x.s.subIndex?.[g] })));
      if (v !== null) sub[g] = Math.round(v);
    }
    return Object.keys(sub).length ? { ...value, stationSubIndex: sub } : value;
  }

  if (!modelNow) return null;
  return zoneValue(zone.id, "modelled", modelNow.pm25, modelNow.pm10, [], model, modelNow.time);
}

function zoneValue(
  zoneId: string,
  kind: LiveZoneValue["kind"],
  pm25Raw: number,
  pm10Raw: number,
  stations: ContributingStation[],
  model: ModelPointResult | null,
  modelTime?: string,
): LiveZoneValue {
  const pm25 = round1(pm25Raw);
  const pm10 = round1(pm10Raw);
  const observedAt = stations.length > 0 ? stations.map((s) => s.observedAt).sort()[0] : (modelTime ?? new Date(0).toISOString());
  const gases = model?.current?.gases;
  return {
    ...(gases ? { gases } : {}),
    zoneId,
    kind,
    aqi: aqiFromConcentrations(pm25, pm10),
    pm25,
    pm10,
    dominant: subIndex("PM10", pm10) > subIndex("PM2.5", pm25) ? "PM10" : "PM2.5",
    observedAt,
    stations,
    forecast: forecastFor(model, pm25, pm10),
  };
}

/**
 * Drops a secondary station when a primary one reports from (nearly) the same
 * place, but keeps what only the secondary has: CPCB's gas sub-indices
 * (NO₂, SO₂, CO, O₃) are merged into the matching primary station.
 */
export function dedupeStations(primary: readonly StationObservation[], secondary: readonly StationObservation[]): StationObservation[] {
  const merged = primary.map((p) => {
    const twin = secondary.find((s) => distanceKm(p, s) < 0.4 && s.subIndex);
    return twin ? { ...p, subIndex: { ...twin.subIndex, ...p.subIndex } } : p;
  });
  const kept = secondary.filter((s) => !primary.some((p) => distanceKm(p, s) < 0.4));
  return [...merged, ...kept];
}
