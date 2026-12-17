/**
 * What every screen shows for a city: each zone's value and provenance label
 * (the website's own rules, lib/cities/mumbai-air.ts), the city KPIs and the
 * overall data status.
 */
import { type CityKpis, STALE_AFTER_MS, type ZoneAir, cityKpis, zonesFromSnapshot } from "@aura/lib/cities/mumbai-air";
import type { CityId } from "@aura/lib/cities/registry";
import type { LiveHistoryPoint, LiveSnapshot, LiveWeather } from "@aura/types/live";
import { type CatalogZone, zoneCatalog } from "./catalog";

export type DataStatus = "LIVE" | "CACHED" | "UNAVAILABLE";
export type ViewZone = CatalogZone & ZoneAir;

export interface CityView {
  city: CityId;
  status: DataStatus;
  generatedAt: string | null;
  zones: ViewZone[];
  kpis: CityKpis;
  weather: LiveWeather | null;
}

/**
 * LIVE: a snapshot fetched now and under 90 minutes old. CACHED: older, or
 * restored from the device. UNAVAILABLE: nothing at all.
 */
export function cityView(city: CityId, snapshot: LiveSnapshot | null, now: Date, fromCache: boolean): CityView {
  const usable = snapshot && snapshot.city === city ? snapshot : null;
  const catalog = zoneCatalog(city);
  const air = zonesFromSnapshot(usable, catalog.map((z) => z.id), now, city);
  const stale = usable ? now.getTime() - Date.parse(usable.generatedAt) > STALE_AFTER_MS : false;
  return {
    city,
    status: !usable ? "UNAVAILABLE" : fromCache || stale ? "CACHED" : "LIVE",
    generatedAt: usable?.generatedAt ?? null,
    zones: catalog.map((z) => ({ ...z, ...air[z.id], zoneId: z.id })),
    kpis: cityKpis(air),
    weather: usable?.weather ?? null,
  };
}

/** City-average AQI per recorded point, over the city's own zones only. */
export function cityTrend(city: CityId, points: readonly LiveHistoryPoint[]): { time: string; aqi: number }[] {
  const ids = new Set(zoneCatalog(city).map((z) => z.id));
  const out: { time: string; aqi: number }[] = [];
  for (const p of points) {
    const values = Object.entries(p.zones)
      .filter(([id]) => ids.has(id))
      .map(([, z]) => z.aqi);
    if (values.length) out.push({ time: p.time, aqi: Math.round(values.reduce((a, b) => a + b, 0) / values.length) });
  }
  return out;
}
