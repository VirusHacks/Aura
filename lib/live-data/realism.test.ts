import { describe, expect, it } from "vitest";
import { POLLUTION_SOURCES } from "../../data/pollution-sources";
import { DEMO_DATASET } from "../../data/demo-zones";
import type { LiveHistoryPoint, LiveSnapshot, LiveZoneValue } from "../../types/live";
import { liveReadings } from "./readings";
import { liveSourceReadings, offlineSourceReadings } from "./source-signals";
import { parseCpcbRecords } from "./sources/cpcb";
import { parseFirmsCsv } from "./sources/firms";
import { buildTimeline, readingsAt } from "./timeline";

const NOW = "2026-11-29T05:00:00.000Z";
const zone = (zoneId: string, aqi: number): LiveZoneValue => ({
  zoneId,
  kind: "measured",
  aqi,
  pm25: aqi / 2,
  pm10: aqi,
  dominant: "PM2.5",
  observedAt: NOW,
  stations: [{ id: "cpcb:ITO", name: "ITO, Delhi - CPCB", distanceKm: 0.3, weight: 1, aqi, observedAt: NOW }],
  forecast: [1, 2, 3].map((h) => ({ time: new Date(Date.parse(NOW) + h * 3600_000).toISOString(), aqi: aqi - h * 10, pm25: aqi / 2 - h * 5 })),
});
const snapshot = (over: Partial<LiveSnapshot> = {}): LiveSnapshot => ({
  version: 1,
  city: "delhi",
  generatedAt: NOW,
  pipeline: "local",
  sources: [],
  stations: [
    { id: "cpcb:ITO", name: "ITO, Delhi - CPCB", source: "cpcb", lat: 28.6289, lon: 77.241, pm25: 180, pm10: 300, observedAt: NOW, subIndex: { no2: 140, co: 60 } },
    { id: "cpcb:Mayapuri", name: "Mayapuri, Delhi - DPCC", source: "cpcb", lat: 28.64, lon: 77.13, pm25: 150, pm10: 280, observedAt: NOW, subIndex: { so2: 30 } },
  ],
  zones: [zone("z-ig", 300), zone("z-cp", 350)],
  weather: { temperature: 19, windSpeed: 1, windFrom: 310, observedAt: NOW },
  measuredZones: 2,
  ...over,
});

describe("CPCB gases", () => {
  it("keeps NO2 / SO2 / CO / O3 as sub-indices on the station", () => {
    const base = { station: "ITO, Delhi - CPCB", state: "Delhi", latitude: "28.628", longitude: "77.241", last_update: "29-11-2026 10:00:00" };
    const [s] = parseCpcbRecords([
      { ...base, pollutant_id: "PM2.5", avg_value: "320" },
      { ...base, pollutant_id: "NO2", avg_value: "97" },
      { ...base, pollutant_id: "OZONE", avg_value: "17" },
    ]);
    expect(s.subIndex).toEqual({ no2: 97, o3: 17 });
    expect(s.pm25).toBeGreaterThan(120);
  });
});

describe("NASA FIRMS parser", () => {
  it("parses VIIRS CSV and drops low-confidence pixels", () => {
    const csv = [
      "latitude,longitude,bright_ti4,scan,track,acq_date,acq_time,satellite,instrument,confidence,version,bright_ti5,frp,daynight",
      "30.21,75.84,330.1,0.4,0.4,2026-11-29,0812,N,VIIRS,n,2.0NRT,290.1,12.5,D",
      "30.22,75.85,301.0,0.4,0.4,2026-11-29,0812,N,VIIRS,l,2.0NRT,280.0,1.1,D",
    ].join("\n");
    const fires = parseFirmsCsv(csv);
    expect(fires).toEqual([{ lat: 30.21, lon: 75.84, frp: 12.5, detectedAt: "2026-11-29T08:12:00.000Z", confidence: "nominal" }]);
  });

  it("rejects an error page instead of reporting zero fires", () => {
    expect(() => parseFirmsCsv("Invalid MAP_KEY.")).toThrow(/unexpected FIRMS response/);
  });
});

describe("real source signals", () => {
  it("drives traffic hubs from NO2 at the nearest station and says so", () => {
    const ito = liveSourceReadings(POLLUTION_SOURCES, snapshot()).find((s) => s.id === "src-ito")!;
    expect(ito.live).toBe(true);
    expect(ito.basis).toMatch(/^NO₂ sub-index 140 · ITO \(0\.\d km\)$/);
    expect(ito.activity).toBeCloseTo(140 / 300, 2);
  });

  it("uses SO2 for industry and reports no signal when no station is near", () => {
    const rs = liveSourceReadings(POLLUTION_SOURCES, snapshot());
    expect(rs.find((s) => s.id === "src-mayapuri")!.basis).toMatch(/^SO₂ sub-index 30/);
    const bhalswa = rs.find((s) => s.id === "src-bhalswa")!;
    expect(bhalswa.live).toBe(false);
    expect(bhalswa.basis).toMatch(/No station within/);
  });

  it("lights a landfill when a satellite fire is detected next to it, and adds other fires as markers", () => {
    const fires = {
      regionCount: 40,
      nearCityCount: 2,
      windowHours: 24,
      regionLabel: "Punjab, Haryana & Delhi NCR",
      nearCity: [
        { lat: 28.624, lon: 77.328, frp: 8, detectedAt: NOW, confidence: "nominal" as const }, // Ghazipur
        { lat: 28.6, lon: 77.2, frp: 3, detectedAt: NOW, confidence: "high" as const }, // inside the map
      ],
    };
    const rs = liveSourceReadings(POLLUTION_SOURCES, snapshot({ fires }));
    expect(rs.find((s) => s.id === "src-ghazipur")!).toMatchObject({ activity: 1, live: true });
    expect(rs.filter((s) => s.id.startsWith("fire-"))).toHaveLength(1);
  });

  it("never invents an intensity offline", () => {
    expect(offlineSourceReadings(POLLUTION_SOURCES).every((s) => !s.live)).toBe(true);
  });

  it("lists only real places with real coordinates inside Delhi", () => {
    for (const s of POLLUTION_SOURCES) {
      expect(s.geo.lat).toBeGreaterThan(28.4);
      expect(s.geo.lat).toBeLessThan(28.9);
      expect(["traffic", "industrial", "waste-burning"]).toContain(s.category);
    }
  });
});

describe("timeline", () => {
  it("orders recorded hours, now and forecast, and labels each point", () => {
    const history: LiveHistoryPoint[] = [
      { time: "2026-11-29T02:10:00.000Z", zones: { "z-ig": { aqi: 250, pm25: 120, pm10: 240, kind: "measured" as const } } },
      { time: "2026-11-29T02:40:00.000Z", zones: { "z-ig": { aqi: 260, pm25: 125, pm10: 250, kind: "measured" as const } } }, // same hour: latest wins
      { time: "2026-11-29T04:00:00.000Z", zones: { "z-ig": { aqi: 290, pm25: 140, pm10: 280, kind: "measured" as const } } },
      { time: "2026-11-28T01:00:00.000Z", zones: {} }, // older than 24 h: dropped
    ];
    const tl = buildTimeline(snapshot(), history);
    expect(tl.points.map((p) => p.kind)).toEqual(["recorded", "recorded", "now", "forecast", "forecast", "forecast"]);
    expect(tl.nowIndex).toBe(2);
    expect(tl.points[0].values["z-ig"].aqi).toBe(260);
    expect(tl.points[3].values["z-ig"]).toMatchObject({ aqi: 290, kind: "forecast" });
  });

  it("shows forecast values with forecast provenance on the map", () => {
    const snap = snapshot();
    const tl = buildTimeline(snap, []);
    const base = liveReadings(DEMO_DATASET, snap, "traffic-haze");
    const at = readingsAt(base, tl.points[tl.nowIndex + 2]);
    expect(at.find((r) => r.id === "z-cp")).toMatchObject({ aqi: 330, simulated: false, live: { kind: "forecast" } });
  });
});
