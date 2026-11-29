import { describe, expect, it } from "vitest";
import type { AirQualityZonesResponse, CurrentReadingResponse, OperationResult, TripStatusResponse } from "../../types/api";
import type { LiveSnapshot, LiveZoneValue } from "../../types/live";
import { MemoryAirRepo } from "../functions/repo/memory";
import { T0, iso, makeWorld } from "./support";

const zone = (zoneId: string, aqi: number, kind: LiveZoneValue["kind"] = "measured"): LiveZoneValue => ({
  zoneId,
  kind,
  aqi,
  pm25: aqi / 2,
  pm10: aqi,
  dominant: "PM2.5",
  observedAt: new Date(T0.getTime() - 30 * 60_000).toISOString(),
  stations: kind === "measured" ? [{ id: "openaq:1", name: "Chandni Chowk, Delhi - IITM", distanceKm: 0.4, weight: 1, aqi, observedAt: T0.toISOString() }] : [],
  forecast: [],
});

const snapshot = (generatedAt: Date, zones: LiveZoneValue[]): LiveSnapshot => ({
  version: 1,
  city: "delhi",
  generatedAt: generatedAt.toISOString(),
  pipeline: "aws",
  sources: [],
  stations: [],
  zones,
  weather: { temperature: 17.6, windSpeed: 1.1, windFrom: 300, observedAt: generatedAt.toISOString() },
  measuredZones: zones.filter((z) => z.kind === "measured").length,
});

function liveWorld(snap: LiveSnapshot | null) {
  const w = makeWorld();
  const air = new MemoryAirRepo(snap);
  w.ctx.air = air;
  return { ...w, air };
}

describe("live air quality in the API", () => {
  it("serves the latest snapshot on /v1/air/live, 503 before the first ingestion", async () => {
    const empty = liveWorld(null);
    expect((await empty.call("GET", "/v1/air/live", { user: null })).status).toBe(503);

    const snap = snapshot(T0, [zone("z-cc", 412)]);
    const w = liveWorld(snap);
    const res = await w.call("GET", "/v1/air/live", { user: null });
    expect(res.status).toBe(200);
    expect(res.body).toEqual(snap);
  });

  it("uses measured values for public reads, labelled LIVE and not simulated", async () => {
    const w = liveWorld(snapshot(T0, [zone("z-cc", 412)]));
    const cur = (await w.call("GET", "/v1/air-quality/current?zoneId=z-cc", { user: null })).body as CurrentReadingResponse;
    expect(cur.reading).toMatchObject({ aqi: 412, simulated: false, provenance: "verified", temperature: 18, windSpeed: 1.1 });

    const zones = (await w.call("GET", "/v1/air-quality/zones", { user: null })).body as AirQualityZonesResponse;
    const cc = zones.zones.find((z) => z.zoneId === "z-cc")!;
    const cp = zones.zones.find((z) => z.zoneId === "z-cp")!;
    expect(cc).toMatchObject({ aqi: 412, source: "LIVE", isDemo: false });
    expect(cp).toMatchObject({ source: "DEMO", isDemo: true }); // not in the snapshot → scenario model, still labelled
  });

  it("reports live data in /v1/health so clients never show demo labels for live readings", async () => {
    const w = liveWorld(snapshot(T0, [zone("z-cc", 412)]));
    const health = (await w.call("GET", "/v1/health", { user: null })).body as { provenance: string; scenario: { label: string } };
    expect(health.provenance).toBe("verified");
    expect(health.scenario.label).toMatch(/^Live air quality · \d{2}:\d{2} IST$/);
    const offline = liveWorld(null);
    const h2 = (await offline.call("GET", "/v1/health", { user: null })).body as { provenance: string; scenario: { label: string } };
    expect(h2.provenance).toBe("demo");
    expect(h2.scenario.label).not.toMatch(/^Live/);
  });

  it("ignores a stale snapshot (older than 2 h) and falls back to the labelled scenario model", async () => {
    const w = liveWorld(snapshot(new Date(T0.getTime() - 3 * 3600_000), [zone("z-cc", 412)]));
    const cur = (await w.call("GET", "/v1/air-quality/current?zoneId=z-cc", { user: null })).body as CurrentReadingResponse;
    expect(cur.reading.simulated).toBe(true);
    expect(cur.reading.aqi).not.toBe(412);
  });

  it("raises trip alerts from live readings, marked LIVE", async () => {
    const w = liveWorld(snapshot(T0, [zone("z-cc", 412), zone("z-rf", 120, "modelled")]));
    const res = await w.call("POST", "/v1/trips", {
      headers: { "x-aeroscope-client": "watchOS" },
      body: { tripId: "t-live", startedAt: iso(w.now()), mode: "walk", source: "live", origin: { zoneId: "z-cc", simulated: true }, destinationZoneId: "z-rf" },
    });
    expect(res.status).toBe(201);
    const body = res.body as OperationResult & { trip: TripStatusResponse };
    expect(body.alert).toMatchObject({ zoneId: "z-cc", aqi: 412, source: "LIVE", simulated: false });
  });
});

describe("route comparison fairness", () => {
  it("refuses to call a route cleaner when it was scored on much less data than the current one", async () => {
    const { compareRoutes } = await import("../functions/domain/routing/compare");
    const { DEMO_CITY } = await import("../functions/domain/city");
    const route = (id: string, kind: "planned" | "fastest", aqi: number, unknownSeconds: number) => ({
      routeId: id,
      kind,
      provider: "amazon-location" as const,
      estimatedDurationSeconds: 1000,
      distanceMeters: 2000,
      routeAQIScore: aqi,
      timeInElevatedAQIZonesSeconds: 0,
      unknownSeconds,
      zoneSummaries: [],
      zoneIds: ["z-cc", id === "a" ? "z-kg" : "z-ndls", "z-rf"],
      geometry: [],
      world: [],
      isDemo: false,
    });
    const base = { city: DEMO_CITY, fromZoneId: "z-cc", toZoneId: "z-rf", mode: "walk" as const, provider: "amazon-location" as const, scenarioLabel: "x", now: T0 };
    // Alternative looks 40% cleaner but 35% of it is unknown vs 0% of the current route.
    const unfair = compareRoutes({ ...base, scored: [route("p", "planned", 300, 0), route("a", "fastest", 180, 350)] })!;
    expect(unfair.alternative).toBeNull();
    // Same improvement on comparable coverage is offered.
    const fair = compareRoutes({ ...base, scored: [route("p", "planned", 300, 100), route("a", "fastest", 180, 150)] })!;
    expect(fair.alternative).not.toBeNull();
  });
});

describe("recorded history", () => {
  it("returns compact points for the requested window, oldest first", async () => {
    const w = liveWorld(null);
    const old = snapshot(new Date(T0.getTime() - 30 * 3600_000), [zone("z-cc", 300)]);
    const recent = snapshot(new Date(T0.getTime() - 2 * 3600_000), [zone("z-cc", 350)]);
    await w.air.put(old);
    await w.air.put(recent);
    const res = await w.call("GET", "/v1/air/history?hours=24", { user: null });
    expect(res.status).toBe(200);
    const body = res.body as { points: { time: string; zones: Record<string, { aqi: number }> }[]; hours: number };
    expect(body.hours).toBe(24);
    expect(body.points).toHaveLength(1);
    expect(body.points[0].zones["z-cc"].aqi).toBe(350);
  });
});
