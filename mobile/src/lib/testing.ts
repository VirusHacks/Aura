/** Test fixtures shared by the pure-logic tests (not shipped in screens). */
import type { LiveSnapshot, LiveZoneValue } from "@aura/types/live";
import type { CityId } from "@aura/lib/cities/registry";

export const NOW = new Date("2026-12-17T09:30:00.000Z");

export const zoneValue = (zoneId: string, aqi: number, kind: LiveZoneValue["kind"] = "measured", distanceKm = 1.2): LiveZoneValue => ({
  zoneId,
  kind,
  aqi,
  pm25: Math.round(aqi / 2),
  pm10: aqi,
  dominant: "PM2.5",
  observedAt: new Date(NOW.getTime() - 20 * 60_000).toISOString(),
  stations: kind === "measured" ? [{ id: "cpcb:1", name: "Test station", distanceKm, weight: 1, aqi, observedAt: NOW.toISOString() }] : [],
  forecast: [0, 1, 2, 3].map((h) => ({ time: new Date(NOW.getTime() + h * 3600_000).toISOString(), aqi: aqi + h * 10, pm25: aqi / 2 })),
});

export const snapshot = (city: CityId, zones: LiveZoneValue[], generatedAt = NOW): LiveSnapshot => ({
  version: 1,
  city,
  generatedAt: generatedAt.toISOString(),
  pipeline: "aws",
  sources: [],
  stations: [],
  zones,
  weather: { temperature: 24.2, windSpeed: 2.1, windFrom: 300, observedAt: generatedAt.toISOString() },
  measuredZones: zones.filter((z) => z.kind === "measured").length,
});

/** A fetch that answers from a table of path → [status, body]. */
export function fakeFetch(table: Record<string, [number, unknown] | (() => Promise<never>)>) {
  const calls: { url: string; init?: RequestInit }[] = [];
  const fn = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, init });
    const path = url.replace(/^https?:\/\/[^/]+/, "");
    const hit = table[path];
    if (!hit) return new Response(JSON.stringify({ error: "Not found" }), { status: 404 });
    if (typeof hit === "function") return hit();
    return new Response(JSON.stringify(hit[1]), { status: hit[0], headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  return { fn, calls };
}
