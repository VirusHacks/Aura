import { describe, expect, it } from "vitest";
import { MUMBAI_ZONES } from "../../data/mumbai-zones";
import type { LiveSnapshot, LiveZoneValue } from "../../types/live";
import { CITY_CONFIGS, DELHI, MUMBAI, inBox } from "../live-data/city";
import { buildLiveSnapshot } from "../live-data/snapshot";
import { cityKpis, demoZones, metricIndex, no2SubIndex, zonesFromSnapshot } from "./mumbai-air";
import { mumbaiToGeo, mumbaiToWorld } from "./mumbai-bounds";
import { cityFromParam, isCityId } from "./registry";

const NOW = new Date("2026-12-16T06:00:00Z");

describe("city registry", () => {
  it("defaults to Delhi for existing clients and rejects unknown cities", () => {
    expect(cityFromParam(null)).toBe("delhi");
    expect(cityFromParam("")).toBe("delhi");
    expect(cityFromParam("Mumbai")).toBe("mumbai");
    expect(cityFromParam("bombay")).toBeNull();
    expect(cityFromParam("delhi;drop")).toBeNull();
    expect(isCityId("mumbai")).toBe(true);
  });

  it("has a live-data config for every city", () => {
    expect(Object.keys(CITY_CONFIGS).sort()).toEqual(["delhi", "mumbai"]);
    for (const [id, c] of Object.entries(CITY_CONFIGS)) expect(c.id).toBe(id);
  });
});

describe("Mumbai configuration", () => {
  it("has at least 40 zones, every anchor inside Mumbai and none inside Delhi", () => {
    expect(MUMBAI_ZONES.length).toBeGreaterThanOrEqual(40);
    expect(new Set(MUMBAI_ZONES.map((z) => z.id)).size).toBe(MUMBAI_ZONES.length);
    for (const z of MUMBAI_ZONES) {
      expect(inBox(MUMBAI.bbox, z.lat, z.lon), z.id).toBe(true);
      expect(inBox(DELHI.bbox, z.lat, z.lon), z.id).toBe(false);
    }
    // Zone ids never collide with Delhi's.
    for (const id of Object.keys(MUMBAI.zones)) expect(Object.keys(DELHI.zones)).not.toContain(id);
  });

  it("round-trips the world projection to within a metre", () => {
    for (const z of MUMBAI_ZONES.slice(0, 10)) {
      const [x, zz] = mumbaiToWorld(z.lat, z.lon);
      const g = mumbaiToGeo(x, zz);
      expect(Math.abs(g.lat - z.lat)).toBeLessThan(1e-5);
      expect(Math.abs(g.lon - z.lon)).toBeLessThan(1e-5);
    }
  });
});

describe("Mumbai live snapshot", () => {
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  const requested: string[] = [];
  const fakeFetch = (async (input: string | URL | Request) => {
    const url = String(input);
    requested.push(url);
    if (url.startsWith("https://air-quality-api.open-meteo.com")) {
      const n = new URL(url).searchParams.get("latitude")!.split(",").length;
      const point = {
        current: { time: "2026-12-16T06:00", pm2_5: 42, pm10: 88, nitrogen_dioxide: 31 },
        hourly: { time: ["2026-12-16T06:00", "2026-12-16T07:00"], pm2_5: [42, 40], pm10: [88, 84] },
      };
      return json(n === 1 ? point : Array.from({ length: n }, () => point));
    }
    if (url.startsWith("https://api.open-meteo.com")) {
      return json({ current: { time: "2026-12-16T06:00", temperature_2m: 27.1, wind_speed_10m: 3.2, wind_direction_10m: 280, relative_humidity_2m: 62 } });
    }
    if (url.startsWith("https://api.openaq.org/v3/locations?")) {
      return json({
        results: [
          // A Delhi station returned by a sloppy upstream filter must never reach Mumbai zones.
          { id: 1, name: "Anand Vihar, Delhi - DPCC", isMonitor: true, coordinates: { latitude: 28.6469, longitude: 77.3159 }, datetimeLast: { utc: "2026-12-16T05:00:00Z" }, sensors: [{ id: 11, parameter: { name: "pm25" } }] },
          { id: 2, name: "Bandra, Mumbai - MPCB", isMonitor: true, coordinates: { latitude: 19.0596, longitude: 72.8295 }, datetimeLast: { utc: "2026-12-16T05:00:00Z" }, sensors: [{ id: 21, parameter: { name: "pm25" } }, { id: 22, parameter: { name: "pm10" } }] },
        ],
      });
    }
    if (url === "https://api.openaq.org/v3/locations/1/latest") return json({ results: [{ sensorsId: 11, value: 400, datetime: { utc: "2026-12-16T05:00:00Z" } }] });
    if (url === "https://api.openaq.org/v3/locations/2/latest") {
      return json({ results: [{ sensorsId: 21, value: 61, datetime: { utc: "2026-12-16T05:00:00Z" } }, { sensorsId: 22, value: 120, datetime: { utc: "2026-12-16T05:00:00Z" } }] });
    }
    return json({}, 404);
  }) as typeof fetch;

  it("is labelled Mumbai, uses only Mumbai stations and samples the model sparsely", async () => {
    requested.length = 0;
    const snap = await buildLiveSnapshot({ keys: { openaq: "k" }, pipeline: "local", fetchFn: fakeFetch, now: NOW, city: MUMBAI });
    expect(snap.city).toBe("mumbai");
    expect(snap.zones).toHaveLength(MUMBAI_ZONES.length);
    expect(snap.stations.map((s) => s.name)).toEqual(["Bandra, Mumbai - MPCB"]);
    expect(snap.zones.flatMap((z) => z.stations).every((s) => !/Delhi/.test(s.name))).toBe(true);
    expect(snap.zones.find((z) => z.zoneId === "mum-bandra")).toMatchObject({ kind: "measured", pm25: 61 });
    expect(snap.zones.find((z) => z.zoneId === "mum-colaba")).toMatchObject({ kind: "modelled", gases: { no2: 31 } });
    // One CAMS request for the 8 model points, not one point per zone.
    const cams = requested.filter((u) => u.startsWith("https://air-quality-api.open-meteo.com"));
    expect(cams).toHaveLength(1);
    expect(new URL(cams[0]).searchParams.get("latitude")!.split(",")).toHaveLength(MUMBAI.modelPoints!.length);
    expect(snap.method?.modelResolution).toMatch(/0\.4°/);
    expect(snap.weather).toMatchObject({ humidity: 62 });
  });
});

describe("Mumbai zone provenance", () => {
  const zone = (zoneId: string, kind: LiveZoneValue["kind"], distanceKm = 1): LiveZoneValue => ({
    zoneId,
    kind,
    aqi: 150,
    pm25: 60,
    pm10: 140,
    dominant: "PM2.5",
    observedAt: "2026-12-16T05:00:00.000Z",
    stations: kind === "measured" ? [{ id: "s", name: "s", distanceKm, weight: 1, aqi: 150, observedAt: "2026-12-16T05:00:00.000Z" }] : [],
    forecast: [],
  });
  const snap = (zones: LiveZoneValue[], generatedAt = "2026-12-16T05:45:00.000Z", city: LiveSnapshot["city"] = "mumbai"): LiveSnapshot => ({
    version: 1,
    city,
    generatedAt,
    pipeline: "local",
    sources: [],
    stations: [],
    zones,
    weather: null,
    measuredZones: zones.filter((z) => z.kind === "measured").length,
  });
  const ids = ["a", "b", "c", "d"];

  it("labels observed, estimated, modelled and unavailable zones", () => {
    const out = zonesFromSnapshot(snap([zone("a", "measured", 0.8), zone("b", "measured", 4.5), zone("c", "modelled")]), ids, NOW);
    expect(out.a.provenance).toBe("OBSERVED");
    expect(out.b.provenance).toBe("ESTIMATED");
    expect(out.c.provenance).toBe("MODELLED");
    expect(out.d).toMatchObject({ provenance: "UNAVAILABLE", aqi: null });
    expect(out.a.indicative).toBe(true);
  });

  it("marks an old snapshot as cached and rejects another city's snapshot", () => {
    expect(zonesFromSnapshot(snap([zone("a", "measured")], "2026-12-16T03:00:00.000Z"), ["a"], NOW).a.provenance).toBe("CACHED");
    const delhi = zonesFromSnapshot(snap([zone("a", "measured")], undefined, "delhi"), ["a"], NOW);
    expect(delhi.a).toMatchObject({ provenance: "UNAVAILABLE", aqi: null });
  });

  it("never counts missing zones as clean air in the KPIs", () => {
    const out = zonesFromSnapshot(snap([zone("a", "measured")]), ids, NOW);
    const k = cityKpis(out);
    expect(k).toMatchObject({ avgAqi: 150, zonesWithData: 1, zoneCount: 4, highZones: 0, avgPm25: 60 });
    expect(k.byProvenance.UNAVAILABLE).toBe(3);
    expect(metricIndex(out.d, "aqi")).toBeNull();
  });

  it("labels demo values as DEMO", () => {
    const d = demoZones(MUMBAI_ZONES, 1, NOW);
    expect(Object.values(d).every((z) => z.provenance === "DEMO" && z.aqi !== null)).toBe(true);
  });

  it("maps NO₂ onto the CPCB sub-index scale", () => {
    expect(no2SubIndex(40)).toBe(50);
    expect(no2SubIndex(80)).toBe(100);
    expect(no2SubIndex(180)).toBe(200);
    expect(no2SubIndex(1200)).toBe(500);
  });
});
