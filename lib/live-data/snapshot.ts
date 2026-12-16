/**
 * Builds a LiveSnapshot: pulls every configured source in parallel, applies
 * quality gates, fuses stations onto zones and records which sources worked.
 *
 * Runs in the AWS ingestion Lambda (pipeline "aws") and, for local development
 * without AWS, inside the Next.js server (pipeline "local").
 */
import type { FireSummary, LiveSnapshot, LiveSourceStatus, LiveWeather, StationObservation } from "../../types/live";
import { type CityConfig, DELHI, inBox } from "./city";
import { dedupeStations, fuseZone, type ZoneAnchor } from "./fusion";
import { type CallBudget, guardedFetch, MemoryBudget } from "./budget";
import type { FetchFn } from "./http";
import { isFresh, MAX_OBSERVATION_AGE_MS } from "./quality";
import { fetchCpcbStations } from "./sources/cpcb";
import { fetchFires } from "./sources/firms";
import { fetchModelPoints, fetchWeather, type ModelPointResult } from "./sources/open-meteo";
import { fetchOpenAqStations } from "./sources/openaq";

export interface LiveSourceKeys {
  /** OpenAQ v3 key (https://explore.openaq.org/register). */
  openaq?: string;
  /** data.gov.in key (https://data.gov.in → My Account). */
  dataGovIn?: string;
  /** NASA FIRMS MAP_KEY (https://firms.modaps.eosdis.nasa.gov/api/map_key/). */
  firms?: string;
}

export interface BuildOptions {
  keys: LiveSourceKeys;
  pipeline: LiveSnapshot["pipeline"];
  fetchFn?: FetchFn;
  /** Per-provider call caps (DynamoDB-backed in AWS). Defaults to a process-wide in-memory budget. */
  budget?: CallBudget;
  now?: Date;
  city?: CityConfig;
  zones?: readonly ZoneAnchor[];
}

export const anchorsOf = (city: CityConfig): ZoneAnchor[] => Object.entries(city.zones).map(([id, geo]) => ({ id, geo }));
export const DEFAULT_ZONE_ANCHORS: readonly ZoneAnchor[] = anchorsOf(DELHI);

const META: Record<LiveSourceStatus["id"], Omit<LiveSourceStatus, "ok" | "count" | "error">> = {
  openaq: {
    id: "openaq",
    label: "CPCB / DPCC reference stations via OpenAQ",
    attribution: "OpenAQ (CC BY 4.0); data originally from CPCB / DPCC",
    url: "https://openaq.org",
  },
  cpcb: {
    id: "cpcb",
    label: "CPCB real-time AQI (data.gov.in)",
    attribution: "Central Pollution Control Board, Open Government Data Platform India",
    url: "https://data.gov.in/resource/real-time-air-quality-index-various-locations",
  },
  "open-meteo": {
    id: "open-meteo",
    label: "CAMS air-quality model & weather via Open-Meteo",
    attribution: "CAMS ENSEMBLE data provider; Open-Meteo.com (CC BY 4.0)",
    url: "https://open-meteo.com/en/docs/air-quality-api",
  },
  firms: {
    id: "firms",
    label: "Satellite fire detections (NASA FIRMS, VIIRS)",
    attribution: "NASA FIRMS: LANCE / VIIRS 375 m active fire product",
    url: "https://firms.modaps.eosdis.nasa.gov",
  },
};

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

async function settle<T>(p: Promise<T>): Promise<{ ok: true; value: T } | { ok: false; error: string }> {
  try {
    return { ok: true, value: await p };
  } catch (err) {
    return { ok: false, error: message(err) };
  }
}

export class NoLiveDataError extends Error {
  constructor(readonly sources: LiveSourceStatus[]) {
    super(`No live air-quality source succeeded: ${sources.map((s) => `${s.id}: ${s.error ?? "no data"}`).join("; ")}`);
    this.name = "NoLiveDataError";
  }
}

/** Shared by every snapshot built in this process unless a budget is passed in. */
const defaultBudget = new MemoryBudget();

export async function buildLiveSnapshot(opts: BuildOptions): Promise<LiveSnapshot> {
  const baseFetch = opts.fetchFn ?? fetch;
  const budget = opts.budget ?? defaultBudget;
  const clock = () => opts.now ?? new Date();
  const via = (provider: Parameters<typeof guardedFetch>[0]) => guardedFetch(provider, budget, baseFetch, clock);
  const now = opts.now ?? new Date();
  const city = opts.city ?? DELHI;
  const zones = opts.zones ?? anchorsOf(city);
  const skipped = Promise.reject(new Error("no API key configured"));
  skipped.catch(() => undefined);

  // CAMS is sampled at the city's model points when it has them (coarse grid), else at every zone anchor.
  const modelPoints = city.modelPoints ?? zones.map((z) => z.geo);
  const modelIndex = zones.map((z) =>
    city.modelPoints
      ? city.modelPoints.reduce((best, p, i) => (Math.hypot(p.lat - z.geo.lat, p.lon - z.geo.lon) < Math.hypot(city.modelPoints![best].lat - z.geo.lat, city.modelPoints![best].lon - z.geo.lon) ? i : best), 0)
      : zones.indexOf(z),
  );
  const [openaq, cpcb, model, weather, fires] = await Promise.all([
    settle(opts.keys.openaq ? fetchOpenAqStations(opts.keys.openaq, via("openaq"), now, city) : skipped),
    settle(opts.keys.dataGovIn ? fetchCpcbStations(opts.keys.dataGovIn, via("cpcb"), city) : skipped),
    settle(fetchModelPoints(modelPoints, via("open-meteo"), now)),
    settle(fetchWeather(city.centre, via("open-meteo"))),
    settle<FireSummary>(opts.keys.firms ? fetchFires(opts.keys.firms, city, via("firms"), now) : skipped),
  ]);

  const usable = (list: StationObservation[]) => list.filter((s) => inBox(city.bbox, s.lat, s.lon) && isFresh(s.observedAt, now));
  const oaqStations = openaq.ok ? usable(openaq.value) : [];
  const cpcbStations = cpcb.ok ? usable(cpcb.value) : [];
  // OpenAQ carries hourly concentrations with units, so it wins where both report.
  const stations = dedupeStations(oaqStations, cpcbStations);
  const models: (ModelPointResult | null)[] = model.ok ? model.value : modelPoints.map(() => null);

  const status = (id: LiveSourceStatus["id"], r: { ok: boolean; error?: string }, count: number): LiveSourceStatus => ({
    ...META[id],
    ok: r.ok && count > 0,
    count,
    ...(r.ok ? (count > 0 ? {} : { error: "no fresh data" }) : { error: r.error }),
  });
  const sources: LiveSourceStatus[] = [
    status("openaq", openaq, oaqStations.length),
    // CPCB counts every fresh station it supplied (as a station, or as gas readings merged into an OpenAQ twin).
    status("cpcb", cpcb, cpcbStations.length),
    status("open-meteo", model.ok && weather.ok ? { ok: true } : { ok: false, error: !model.ok ? model.error : (weather as { error: string }).error }, model.ok ? modelPoints.length : 0),
    // Zero fires is a valid observation, so FIRMS is "ok" whenever the request worked.
    { ...META.firms, ok: fires.ok, count: fires.ok ? fires.value.regionCount : 0, ...(fires.ok ? {} : { error: fires.error }) },
  ];

  const values = zones.map((z, i) => fuseZone(z, stations, models[modelIndex[i]] ?? null, city.stationRadiusKm)).filter((v) => v !== null);
  if (values.length === 0) throw new NoLiveDataError(sources);

  return {
    version: 1,
    city: city.id,
    generatedAt: now.toISOString(),
    pipeline: opts.pipeline,
    sources,
    stations,
    zones: values,
    weather: weather.ok ? (weather.value as LiveWeather) : null,
    measuredZones: values.filter((v) => v.kind === "measured").length,
    fires: fires.ok ? fires.value : null,
    method: { stationRadiusKm: city.stationRadiusKm, maxObservationAgeHours: MAX_OBSERVATION_AGE_MS / 3600_000, modelResolution: city.modelResolution },
  };
}
