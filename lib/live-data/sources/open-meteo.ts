/**
 * Open-Meteo: CAMS atmospheric-composition model (PM2.5 / PM10, hourly, ~4 day
 * forecast) and current weather. Free, no API key.
 *
 * This is MODEL output on a coarse grid, not a measurement. It is used for:
 * - zones with no fresh ground station nearby (labelled "modelled"), and
 * - the 24 h forecast shape, scaled to each zone's current value.
 *
 * Attribution required: "CAMS ENSEMBLE data provider" + Open-Meteo.
 * Docs: https://open-meteo.com/en/docs/air-quality-api
 */
import type { GeoPoint } from "../../../types/api";
import type { LiveWeather } from "../../../types/live";
import { type FetchFn, getJson, isFiniteNumber } from "../http";

export const OPEN_METEO_AQ_URL = "https://air-quality-api.open-meteo.com/v1/air-quality";
export const OPEN_METEO_WEATHER_URL = "https://api.open-meteo.com/v1/forecast";

export interface ModelSeriesPoint {
  /** ISO hour, UTC. */
  time: string;
  pm25: number;
  pm10: number;
}

export interface ModelPointResult {
  /** Model value for the current hour. */
  current: ModelSeriesPoint | null;
  /** Hourly values from the current hour onward (up to 24 h). */
  hourly: ModelSeriesPoint[];
}

interface AqResponse {
  current?: { time?: string; pm2_5?: number | null; pm10?: number | null };
  hourly?: { time?: string[]; pm2_5?: (number | null)[]; pm10?: (number | null)[] };
}

/** Open-Meteo returns naive ISO times in the requested timezone; we request GMT. */
const utc = (t: string) => (t.endsWith("Z") ? t : t.length === 16 ? `${t}:00Z` : `${t}Z`);

function parseAq(body: AqResponse, now: Date): ModelPointResult {
  const c = body.current;
  const current =
    c && c.time && isFiniteNumber(c.pm2_5) && isFiniteNumber(c.pm10)
      ? { time: new Date(utc(c.time)).toISOString(), pm25: c.pm2_5, pm10: c.pm10 }
      : null;
  const h = body.hourly;
  const hourly: ModelSeriesPoint[] = [];
  const start = now.getTime() - 3600_000;
  if (h?.time && h.pm2_5 && h.pm10) {
    h.time.forEach((t, i) => {
      const pm25 = h.pm2_5?.[i];
      const pm10 = h.pm10?.[i];
      const time = new Date(utc(t));
      if (!isFiniteNumber(pm25) || !isFiniteNumber(pm10) || Number.isNaN(time.getTime())) return;
      if (time.getTime() < start) return;
      hourly.push({ time: time.toISOString(), pm25, pm10 });
    });
  }
  return { current, hourly: hourly.slice(0, 25) };
}

/** CAMS PM2.5 / PM10 for many points in one request (Open-Meteo accepts coordinate lists). */
export async function fetchModelPoints(
  points: readonly GeoPoint[],
  fetchFn: FetchFn,
  now: Date = new Date(),
): Promise<ModelPointResult[]> {
  if (points.length === 0) return [];
  const params = new URLSearchParams({
    latitude: points.map((p) => p.lat.toFixed(4)).join(","),
    longitude: points.map((p) => p.lon.toFixed(4)).join(","),
    current: "pm2_5,pm10",
    hourly: "pm2_5,pm10",
    forecast_days: "2",
    timezone: "GMT",
  });
  const body = await getJson<AqResponse | AqResponse[]>(fetchFn, `${OPEN_METEO_AQ_URL}?${params}`, { timeoutMs: 15_000 });
  const list = Array.isArray(body) ? body : [body];
  if (list.length !== points.length) throw new Error(`expected ${points.length} points, got ${list.length}`);
  return list.map((b) => parseAq(b, now));
}

interface WeatherResponse {
  current?: { time?: string; temperature_2m?: number; wind_speed_10m?: number; wind_direction_10m?: number };
}

/** Current temperature and 10 m wind (m/s, direction it blows FROM) at one point. */
export async function fetchWeather(point: GeoPoint, fetchFn: FetchFn): Promise<LiveWeather> {
  const params = new URLSearchParams({
    latitude: point.lat.toFixed(4),
    longitude: point.lon.toFixed(4),
    current: "temperature_2m,wind_speed_10m,wind_direction_10m",
    wind_speed_unit: "ms",
    timezone: "GMT",
  });
  const body = await getJson<WeatherResponse>(fetchFn, `${OPEN_METEO_WEATHER_URL}?${params}`);
  const c = body.current;
  if (!c?.time || !isFiniteNumber(c.temperature_2m) || !isFiniteNumber(c.wind_speed_10m) || !isFiniteNumber(c.wind_direction_10m)) {
    throw new Error("weather response incomplete");
  }
  return {
    temperature: Math.round(c.temperature_2m * 10) / 10,
    windSpeed: Math.round(c.wind_speed_10m * 10) / 10,
    windFrom: Math.round(c.wind_direction_10m),
    observedAt: new Date(utc(c.time)).toISOString(),
  };
}
