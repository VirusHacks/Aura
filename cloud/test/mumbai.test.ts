import { describe, expect, it } from "vitest";
import { MUMBAI_ZONES } from "../../data/mumbai-zones";
import type { LiveSnapshot, LiveZoneValue } from "../../types/live";
import { DEMO_CITY, airQualityZone, buildMumbaiCity, cityReading, liveCity, normalizeScenario, readingsByZone, withLive, zoneReading } from "../functions/domain/city";
import { T0 } from "./support";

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
