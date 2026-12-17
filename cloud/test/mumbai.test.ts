import { describe, expect, it } from "vitest";
import { MUMBAI_ZONE_LINKS } from "../../data/mumbai-commute";
import { MUMBAI_ZONES } from "../../data/mumbai-zones";
import type { AirQualityZonesResponse, CurrentReadingResponse, Evaluation, OperationResult, RouteComparison, TripStatusResponse } from "../../types/api";
import type { LiveSnapshot, LiveZoneValue } from "../../types/live";
import { DEMO_CITY, airQualityZone, buildMumbaiCity, cityReading, liveCity, normalizeScenario, readingsByZone, withLive, zoneReading } from "../functions/domain/city";
import { loadCity } from "../functions/app/context";
import { resolveCity } from "../functions/domain/city-select";
import { makeZoneGraph } from "../functions/domain/routing/zone-graph";
import { MemoryAirRepo } from "../functions/repo/memory";
import { HttpError } from "../functions/shared/errors";
import { T0, iso, makeWorld } from "./support";

// ---------------------------------------------------------------- helpers

export const anchorOf = (id: string) => {
  const z = MUMBAI_ZONES.find((m) => m.id === id)!;
  return { lat: z.lat, lon: z.lon };
};

export const mumbaiZone = (zoneId: string, aqi: number, observedAt = new Date(T0.getTime() - 20 * 60_000)): LiveZoneValue => ({
  zoneId,
  kind: "measured",
  aqi,
  pm25: aqi / 2,
  pm10: aqi,
  dominant: "PM2.5",
  observedAt: observedAt.toISOString(),
  stations: [],
  forecast: [],
});

export const mumbaiSnapshot = (generatedAt: Date, zones: LiveZoneValue[], city: LiveSnapshot["city"] = "mumbai"): LiveSnapshot => ({
  version: 1,
  city,
  generatedAt: generatedAt.toISOString(),
  pipeline: "aws",
  sources: [],
  stations: [],
  zones,
  weather: { temperature: 27.4, windSpeed: 3.2, windFrom: 270, observedAt: generatedAt.toISOString() },
  measuredZones: zones.length,
});

const scenario = normalizeScenario({});

// ---------------------------------------------------------------- tests

describe("live-only city model", () => {
  it("builds Mumbai as a live-only city with 51 zones and a projection", () => {
    const c = buildMumbaiCity();
    expect(c.id).toBe("mumbai");
    expect(c.liveOnly).toBe(true);
    expect(c.dataset.zones).toHaveLength(51);
    expect(c.projection).not.toBeNull();
    expect(c.links.length).toBeGreaterThan(50);
  });

  it("has no reading for a Mumbai zone without a fresh live value", () => {
    const empty = withLive(buildMumbaiCity(), null);
    expect(cityReading(empty, empty.byId.get("mum-colaba")!, scenario)).toBeNull();

    const one = withLive(buildMumbaiCity(), liveCity(mumbaiSnapshot(T0, [mumbaiZone("mum-colaba", 180)]), T0));
    expect(readingsByZone(one, scenario).size).toBe(1);
  });

  it("uses the live value when there is one, and never model weather", () => {
    const c = withLive(buildMumbaiCity(), liveCity(mumbaiSnapshot(T0, [mumbaiZone("mum-colaba", 180)]), T0));
    expect(cityReading(c, c.byId.get("mum-colaba")!, scenario)).toMatchObject({ zoneId: "mum-colaba", aqi: 180, simulated: false, temperature: 27, windSpeed: 3.2 });

    const noWeather = withLive(buildMumbaiCity(), liveCity({ ...mumbaiSnapshot(T0, [mumbaiZone("mum-colaba", 180)]), weather: null }, T0));
    expect(cityReading(noWeather, noWeather.byId.get("mum-colaba")!, scenario)).toMatchObject({ temperature: null, windSpeed: null });
  });

  it("never presents an unavailable Mumbai zone as clean", () => {
    const c = withLive(buildMumbaiCity(), null);
    const z = airQualityZone(c.byId.get("mum-colaba")!, scenario, c.dataset.provenance, T0.toISOString(), c.live, true);
    expect(z).toMatchObject({ aqi: null, aqiCategory: null, pm25: null, source: "UNAVAILABLE", isDemo: false });
  });

  it("keeps Delhi on the scenario model", () => {
    const cc = DEMO_CITY.byId.get("z-cc")!;
    expect(cityReading(DEMO_CITY, cc, scenario)).toEqual(zoneReading(cc, scenario, DEMO_CITY.dataset.provenance, null));
    expect(DEMO_CITY).toMatchObject({ id: "delhi", liveOnly: false });
  });
});

describe("choosing the city", () => {
  it("picks the city from an explicit id, zone ids, then GPS, else Delhi", () => {
    expect(resolveCity({ explicit: "mumbai" })).toBe("mumbai");
    expect(resolveCity({ zoneIds: ["mum-colaba"] })).toBe("mumbai");
    expect(resolveCity({ zoneIds: [null, undefined, "z-cc"] })).toBe("delhi");
    expect(resolveCity({ geo: { lat: 19.07, lon: 72.87 } })).toBe("mumbai");
    expect(resolveCity({ geo: { lat: 28.63, lon: 77.21 } })).toBe("delhi");
    expect(resolveCity({ geo: { lat: 12.97, lon: 77.59 } })).toBe("mumbai"); // Bengaluru: nearer Mumbai's zones
    expect(resolveCity({})).toBe("delhi");
  });

  it("rejects zones from two cities and unknown cities", () => {
    const status = (f: () => unknown) => {
      try {
        f();
      } catch (e) {
        return e instanceof HttpError ? e.status : -1;
      }
      return 0;
    };
    expect(status(() => resolveCity({ zoneIds: ["z-cc", "mum-colaba"] }))).toBe(400);
    expect(status(() => resolveCity({ explicit: "delhi", zoneIds: ["mum-colaba"] }))).toBe(400);
    expect(status(() => resolveCity({ explicit: "pune" }))).toBe(400);
  });

  it("loads Mumbai from its own store and ignores another city's snapshot", async () => {
    const w = makeWorld();
    w.ctx.airFor = () => new MemoryAirRepo(mumbaiSnapshot(T0, [mumbaiZone("mum-colaba", 150)], "delhi"));
    expect((await loadCity(w.ctx, "mumbai")).live).toBeNull();

    w.ctx.airFor = (city) => new MemoryAirRepo(city === "mumbai" ? mumbaiSnapshot(T0, [mumbaiZone("mum-colaba", 150)]) : null);
    const c = await loadCity(w.ctx, "mumbai");
    expect(c.id).toBe("mumbai");
    expect(c.live?.byZone.get("mum-colaba")?.aqi).toBe(150);
    expect((await loadCity(w.ctx)).id).toBe("delhi");
  });

  it("loads Mumbai with no reading when there is no air store", async () => {
    const w = makeWorld();
    const c = await loadCity(w.ctx, "mumbai");
    expect(c.live).toBeNull();
    expect(c.liveOnly).toBe(true);
  });
});

// ---------------------------------------------------------------- trips

function mumbaiWorld(snap: LiveSnapshot | null) {
  const w = makeWorld();
  w.ctx.airFor = (city) => new MemoryAirRepo(city === "mumbai" ? snap : null);
  return w;
}
type W = ReturnType<typeof makeWorld>;
type Started = OperationResult & { trip: TripStatusResponse; evaluation: Evaluation };

const neighbours = (id: string) => MUMBAI_ZONE_LINKS.flatMap(([a, b]) => (a === id ? [b] : b === id ? [a] : []));
const COLABA_NEXT = neighbours("mum-colaba")[0];

const startTrip = (w: W, body: Record<string, unknown>, tripId = "m1") =>
  w.call("POST", "/v1/trips", { body: { tripId, startedAt: iso(w.now()), mode: "walk", source: "live", ...body } });
const locate = (w: W, location: Record<string, unknown>, tripId = "m1") =>
  w.call("POST", `/v1/trips/${tripId}/events`, { body: { type: "location", at: iso(w.now()), location } });

describe("Mumbai trips", () => {
  it("starts a Mumbai trip from GPS, records the city and alerts on entry to poor air", async () => {
    const w = mumbaiWorld(mumbaiSnapshot(T0, [mumbaiZone("mum-colaba", 260), ...neighbours("mum-colaba").map((z) => mumbaiZone(z, 90))]));
    const res = await startTrip(w, { origin: { geo: anchorOf("mum-colaba"), simulated: false } });
    expect(res.status).toBe(201);
    const body = res.body as Started;
    expect(body.trip.city).toBe("mumbai");
    expect(body.evaluation.reading?.aqi).toBe(260);
    expect(body.alert).not.toBeNull();
  });

  it("keeps a Mumbai trip running without alerts when data is stale", async () => {
    const w = mumbaiWorld(mumbaiSnapshot(new Date(T0.getTime() - 3 * 3600_000), [mumbaiZone("mum-colaba", 400)]));
    const res = await startTrip(w, { origin: { geo: anchorOf("mum-colaba"), simulated: false } });
    expect(res.status).toBe(201);
    const body = res.body as Started;
    expect(body.trip.city).toBe("mumbai");
    expect(body.evaluation.reading).toBeNull();
    expect(body.evaluation.suppression).toBe("stale-data");
    expect(body.alert).toBeNull();

    w.advance(60);
    expect((await locate(w, { geo: anchorOf("mum-colaba"), simulated: false })).status).toBe(200);
    const stored = await w.trips.get("alice", "m1");
    expect(stored!.exposure.knownSeconds).toBe(0);
    expect(stored!.currentZoneId).toBe("mum-colaba");
  });

  it("does not look ahead into a Mumbai zone with no reading", async () => {
    const plan = { origin: { zoneId: "mum-colaba", simulated: true }, plannedZoneIds: ["mum-colaba", COLABA_NEXT], destinationZoneId: COLABA_NEXT };
    const unknownNext = mumbaiWorld(mumbaiSnapshot(T0, [mumbaiZone("mum-colaba", 90)]));
    const quiet = (await startTrip(unknownNext, plan)).body as Started;
    expect(quiet.evaluation.upcoming).toBeNull();
    expect(quiet.alert).toBeNull();

    const poorNext = mumbaiWorld(mumbaiSnapshot(T0, [mumbaiZone("mum-colaba", 90), mumbaiZone(COLABA_NEXT, 320)]));
    const warned = (await startTrip(poorNext, plan)).body as Started;
    expect(warned.alert).toMatchObject({ kind: "upcoming-zone", zoneId: COLABA_NEXT });
  });

  it("refuses to switch a Mumbai trip to Delhi", async () => {
    const w = mumbaiWorld(mumbaiSnapshot(T0, [mumbaiZone("mum-colaba", 90)]));
    await startTrip(w, { origin: { geo: anchorOf("mum-colaba"), simulated: false } });
    const res = await locate(w, { geo: { lat: 28.63, lon: 77.21 }, simulated: false });
    expect(res.status).toBe(404);
    expect(res.body).toMatchObject({ code: "outside-coverage" });
    expect((res.body as { error: string }).error).toContain("Mumbai");
  });

  it("fixes the city from the first position when the trip started without one", async () => {
    const w = mumbaiWorld(mumbaiSnapshot(T0, [mumbaiZone("mum-colaba", 120)]));
    expect((await startTrip(w, {})).status).toBe(201);
    const res = await locate(w, { geo: anchorOf("mum-colaba"), simulated: false });
    expect(res.status).toBe(200);
    expect((await w.trips.get("alice", "m1"))!.city).toBe("mumbai");
  });

  it("reads trips stored before cities as Delhi", async () => {
    const w = mumbaiWorld(null);
    await startTrip(w, { origin: { zoneId: "z-cc", simulated: true } });
    const stored = (await w.trips.get("alice", "m1"))!;
    const legacy: Record<string, unknown> = { ...stored };
    delete legacy.city;
    w.trips.trips.set("alice|m1", legacy as unknown as typeof stored);
    w.advance(30);
    const res = await locate(w, { zoneId: "z-cc", simulated: true });
    expect(res.status).toBe(200);
    expect((res.body as { evaluation: Evaluation }).evaluation.reading?.zoneId).toBe("z-cc");
  });

  it("rejects planned zones from two cities", async () => {
    const w = mumbaiWorld(null);
    const res = await startTrip(w, { plannedZoneIds: ["z-cc", "mum-colaba"] });
    expect(res.status).toBe(400);
  });

  it("evaluates a Mumbai position without a trip", async () => {
    const w = mumbaiWorld(mumbaiSnapshot(T0, [mumbaiZone("mum-colaba", 150)]));
    const res = await w.call("POST", "/v1/alerts/evaluate?city=mumbai", { body: { location: { zoneId: "mum-colaba", simulated: true } } });
    expect(res.status).toBe(200);
    expect((res.body as { reading: { zoneId: string; aqi: number } }).reading).toMatchObject({ zoneId: "mum-colaba", aqi: 150 });
  });
});

// ---------------------------------------------------------------- routes

/** A shortest path A → B → C with another two-hop way round (A → D → C), so a cleaner route exists. */
function detour() {
  const city = buildMumbaiCity();
  const graph = makeZoneGraph(city, new Map());
  for (const [a] of MUMBAI_ZONE_LINKS)
    for (const b of neighbours(a))
      for (const c of neighbours(b)) {
        if (c === a || neighbours(a).includes(c)) continue;
        const path = graph.path(a, c, "distance");
        if (!path || path.length !== 3 || path[1] !== b) continue;
        const d = neighbours(a).find((x) => x !== b && neighbours(c).includes(x));
        if (d) return { from: a, via: b, to: c, around: d };
      }
  throw new Error("no detour in the Mumbai graph");
}

const compare = (w: W, from: string, to: string) => w.call("POST", "/v1/routes/compare", { body: { fromZoneId: from, toZoneId: to, mode: "walk" } });
const everyZone = (aqi: number, except: Record<string, number | null> = {}) =>
  MUMBAI_ZONES.flatMap((z) => (z.id in except ? (except[z.id] === null ? [] : [mumbaiZone(z.id, except[z.id]!)]) : [mumbaiZone(z.id, aqi)]));

describe("Mumbai routes", () => {
  const { from, via, to } = detour();

  it("offers a cleaner Mumbai route that avoids a poor zone", async () => {
    const w = mumbaiWorld(mumbaiSnapshot(T0, everyZone(80, { [via]: 300 })));
    const res = await compare(w, from, to);
    expect(res.status).toBe(200);
    const body = res.body as RouteComparison;
    const fastest = body.alternatives.find((a) => a.kind === "fastest")!;
    const cleaner = body.alternatives.find((a) => a.kind === "cleaner")!;
    expect(fastest.zoneIds).toContain(via);
    expect(cleaner.zoneIds).not.toContain(via);
    expect(cleaner.routeAQIScore!).toBeLessThan(fastest.routeAQIScore!);
  });

  it("answers 503 when a route end has no fresh reading", async () => {
    const w = mumbaiWorld(mumbaiSnapshot(T0, everyZone(80, { [to]: null })));
    const res = await compare(w, from, to);
    expect(res.status).toBe(503);
    expect((res.body as { error: string }).error).toBe("No fresh readings to compare routes");
  });

  it("never scores an unknown zone as clean", async () => {
    const w = mumbaiWorld(mumbaiSnapshot(T0, everyZone(80, { [via]: null })));
    const res = await compare(w, from, to);
    expect(res.status).toBe(200);
    for (const alt of (res.body as RouteComparison).alternatives) {
      expect(alt.zoneSummaries.map((z) => z.zoneId)).not.toContain(via);
      if (alt.kind === "fastest") expect(alt.unknownSeconds).toBeGreaterThan(0);
    }
  });

  it("rejects a route between Delhi and Mumbai zones", async () => {
    const w = mumbaiWorld(mumbaiSnapshot(T0, everyZone(80)));
    expect((await compare(w, "z-cc", from)).status).toBe(400);
  });
});

// ---------------------------------------------------------------- public reads

describe("Mumbai public reads", () => {
  it("lists Mumbai zones with live values and UNAVAILABLE where there are none", async () => {
    const w = mumbaiWorld(mumbaiSnapshot(T0, [mumbaiZone("mum-colaba", 150)]));
    const res = await w.call("GET", "/v1/air-quality/zones?city=mumbai", { user: null });
    expect(res.status).toBe(200);
    const body = res.body as AirQualityZonesResponse;
    expect(body.zones).toHaveLength(51);
    expect(body.zones.find((z) => z.zoneId === "mum-colaba")).toMatchObject({ aqi: 150, source: "LIVE", isDemo: false });
    expect(body.zones.find((z) => z.zoneId === "mum-fort")).toMatchObject({ aqi: null, source: "UNAVAILABLE", isDemo: false });
    expect(body.sourceLabel).toMatch(/Live pipeline/);

    const one = await w.call("GET", "/v1/air-quality/zones/mum-fort?city=mumbai", { user: null });
    expect(one.body).toMatchObject({ zone: { zoneId: "mum-fort", source: "UNAVAILABLE" } });
  });

  it("serves Mumbai's zones and links on /v1/city?city=mumbai", async () => {
    const w = mumbaiWorld(null);
    const body = (await w.call("GET", "/v1/city?city=mumbai", { user: null })).body as { dataset: { zones: unknown[]; links: unknown } };
    expect(body.dataset.zones).toHaveLength(51);
    expect(body.dataset.links).toEqual(MUMBAI_ZONE_LINKS);
  });

  it("answers Mumbai's current reading at a GPS fix", async () => {
    const w = mumbaiWorld(mumbaiSnapshot(T0, [mumbaiZone("mum-colaba", 150)]));
    const { lat, lon } = anchorOf("mum-colaba");
    const body = (await w.call("GET", `/v1/air-quality/current?city=mumbai&lat=${lat}&lon=${lon}`, { user: null })).body as CurrentReadingResponse;
    expect(body.match.zoneId).toBe("mum-colaba");
    expect(body.reading?.aqi).toBe(150);

    const { lat: fLat, lon: fLon } = anchorOf("mum-fort");
    const none = (await w.call("GET", `/v1/air-quality/current?city=mumbai&lat=${fLat}&lon=${fLon}`, { user: null })).body as CurrentReadingResponse;
    expect(none.reading).toBeNull();
    expect(none.scenario.label).toBe("Live air quality · 15:00 IST");
  });

  it("rejects an unknown city", async () => {
    const w = mumbaiWorld(null);
    const res = await w.call("GET", "/v1/air-quality/zones?city=pune", { user: null });
    expect(res.status).toBe(400);
  });

  it("keeps Delhi's responses when no city is given", async () => {
    const w = mumbaiWorld(null);
    const plain = await w.call("GET", "/v1/air-quality/zones", { user: null });
    const delhi = await w.call("GET", "/v1/air-quality/zones?city=delhi", { user: null });
    expect(delhi.body).toEqual(plain.body);
    expect((plain.body as AirQualityZonesResponse).zones[0].zoneId).toMatch(/^z-/);
  });

  it("runs Mumbai without an air store", async () => {
    const w = makeWorld();
    const zones = (await w.call("GET", "/v1/air-quality/zones?city=mumbai", { user: null })).body as AirQualityZonesResponse;
    expect(zones.zones.every((z) => z.source === "UNAVAILABLE")).toBe(true);
    expect(zones.scenario.label).toBe("No fresh reading for this area");
    const res = await startTrip(w, { origin: { geo: anchorOf("mum-colaba"), simulated: false } });
    expect(res.status).toBe(201);
    expect((res.body as Started).evaluation.suppression).toBe("stale-data");
  });
});
