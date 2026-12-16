/**
 * Live air-quality snapshot: real observations fused onto the 17 modelled zones.
 *
 * Shared by the ingestion Lambda (cloud/functions/handlers/air-ingest.ts), the
 * public `/v1/air/live` API, the Next.js `/api/air-quality/live` route and the
 * dashboard. Every number carries how it was obtained, so the UI never has to
 * guess whether a value is measured, modelled or a what-if scenario.
 */

import type { CityId } from "../lib/cities/registry";

/** How a zone value was obtained. */
export type LiveValueKind =
  /** Interpolated from ground monitoring stations (CPCB / DPCC) near the zone. */
  | "measured"
  /** No fresh station nearby: CAMS atmospheric-model estimate for the zone's grid cell. */
  | "modelled";

export type LiveSourceId = "openaq" | "cpcb" | "open-meteo" | "firms";

/** One ground monitoring station's latest hourly observation. */
export interface StationObservation {
  /** Stable id, prefixed with the source, e.g. `openaq:8118` or `cpcb:Anand Vihar, Delhi - DPCC`. */
  id: string;
  name: string;
  source: LiveSourceId;
  lat: number;
  lon: number;
  /** µg/m³, when the station reported it. */
  pm25?: number;
  /** µg/m³, when the station reported it. */
  pm10?: number;
  /** ISO time of the observation (UTC). */
  observedAt: string;
  /**
   * Other pollutants' CPCB sub-indices (0–500) when the station reports them:
   * NO2 / CO point to traffic, SO2 to industry and fuel burning, O3 to photochemistry.
   */
  subIndex?: Partial<Record<"no2" | "so2" | "co" | "o3" | "nh3", number>>;
}

/** One satellite thermal-anomaly detection (NASA FIRMS, VIIRS). */
export interface FireDetection {
  lat: number;
  lon: number;
  /** Fire radiative power, MW. */
  frp: number;
  /** ISO time of the satellite overpass (UTC). */
  detectedAt: string;
  confidence: "low" | "nominal" | "high";
}

export interface FireSummary {
  /** Detections in the regional box (Punjab, Haryana, Delhi NCR) over the window. */
  regionCount: number;
  /** Detections within 50 km of the city centre. */
  nearCityCount: number;
  windowHours: number;
  /** Highest-power detections near the city (capped), for the map. */
  nearCity: FireDetection[];
  /** Label of the regional box, e.g. "Punjab, Haryana & Delhi NCR". */
  regionLabel: string;
}

/** A station that contributed to a zone value, with its weight. */
export interface ContributingStation {
  id: string;
  name: string;
  distanceKm: number;
  weight: number;
  aqi: number;
  observedAt: string;
}

export interface LiveZoneValue {
  zoneId: string;
  kind: LiveValueKind;
  aqi: number;
  /** µg/m³ */
  pm25: number;
  /** µg/m³ */
  pm10: number;
  dominant: "PM2.5" | "PM10";
  /** Oldest observation time used for this value (ISO). */
  observedAt: string;
  /** Empty for modelled values. */
  stations: ContributingStation[];
  /** Hourly AQI for the next 24 h: CAMS forecast scaled to this zone's current value. */
  forecast: LiveForecastPoint[];
  /**
   * Gaseous pollutants from the CAMS model for this zone's model cell, µg/m³
   * (modelled even when PM is measured). Absent when the model did not return them.
   */
  gases?: Partial<Record<"no2" | "so2" | "o3" | "co", number>>;
  /** Weighted CPCB sub-indices (0–500) of the contributing stations' gases, when they report any. */
  stationSubIndex?: Partial<Record<"no2" | "so2" | "co" | "o3" | "nh3", number>>;
}

export interface LiveForecastPoint {
  /** ISO hour (UTC). */
  time: string;
  aqi: number;
  pm25: number;
}

export interface LiveWeather {
  temperature: number;
  /** m/s */
  windSpeed: number;
  /** Compass bearing the wind blows FROM, degrees. */
  windFrom: number;
  observedAt: string;
  /** Relative humidity, %. */
  humidity?: number;
  /** Precipitation in the last hour, mm. */
  precipitation?: number;
  /** Surface pressure, hPa. */
  pressure?: number;
  /** Cloud cover, %. */
  cloudCover?: number;
  /** Where the weather was sampled. */
  at?: { lat: number; lon: number };
}

export interface LiveSourceStatus {
  id: LiveSourceId;
  label: string;
  attribution: string;
  url: string;
  ok: boolean;
  /** Stations (or grid points) this source contributed. */
  count: number;
  /** Why the source was skipped or failed (no key, HTTP error...). */
  error?: string;
}

export interface LiveSnapshot {
  version: 1;
  city: CityId;
  /** When the pipeline produced this snapshot (ISO). */
  generatedAt: string;
  /** Where it was produced: the AWS ingestion pipeline or the local dev fallback. */
  pipeline: "aws" | "local";
  sources: LiveSourceStatus[];
  stations: StationObservation[];
  zones: LiveZoneValue[];
  weather: LiveWeather | null;
  /** Count of zones backed by station measurements. */
  measuredZones: number;
  /** Satellite fire detections (null when the FIRMS source is not configured or failed). */
  fires?: FireSummary | null;
  /** Fusion settings used, so the UI can state its method. */
  method?: { stationRadiusKm: number; maxObservationAgeHours: number; modelResolution: string };
}

/** One past moment of the city, as recorded by the pipeline (compact form for timelines). */
export interface LiveHistoryPoint {
  time: string;
  zones: Record<string, { aqi: number; pm25: number; pm10: number; kind: LiveValueKind }>;
}

/** Compact a snapshot for history storage (~2 KB instead of ~30 KB). */
export function toHistoryPoint(s: LiveSnapshot): LiveHistoryPoint {
  const zones: LiveHistoryPoint["zones"] = {};
  for (const z of s.zones) zones[z.zoneId] = { aqi: z.aqi, pm25: z.pm25, pm10: z.pm10, kind: z.kind };
  return { time: s.generatedAt, zones };
}
