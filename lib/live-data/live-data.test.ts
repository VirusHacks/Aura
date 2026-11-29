import { describe, expect, it } from "vitest";
import { aqiFromConcentrations } from "../aqi";
import type { StationObservation } from "../../types/live";
import { dedupeStations, fuseZone } from "./fusion";
import { isFresh, plausiblePm } from "./quality";
import { buildLiveSnapshot } from "./snapshot";
import { parseCpcbRecords, parseCpcbTime } from "./sources/cpcb";
import type { ModelPointResult } from "./sources/open-meteo";

const NOW = new Date("2026-11-29T05:00:00Z");
const CP = { id: "z-cp", geo: { lat: 28.6315, lon: 77.2167 } };

const model = (pm25: number, pm10: number): ModelPointResult => ({
  current: { time: "2026-11-29T05:00:00.000Z", pm25, pm10 },
  hourly: Array.from({ length: 30 }, (_, i) => ({
    time: new Date(NOW.getTime() + i * 3600_000).toISOString(),
    pm25: pm25 * (i < 12 ? 1 : 0.5),
    pm10: pm10 * (i < 12 ? 1 : 0.5),
  })),
});

const station = (id: string, lat: number, lon: number, pm25?: number, pm10?: number): StationObservation => ({
  id,
  name: id,
  source: "openaq",
  lat,
  lon,
  pm25,
  pm10,
  observedAt: "2026-11-29T04:00:00.000Z",
});

describe("fuseZone", () => {
  it("uses inverse-distance weights so the nearer station dominates", () => {
    const near = station("near", 28.6315, 77.2167, 200, 350); // ~0 km
    const far = station("far", 28.6315, 77.27, 100, 180); // ~5.2 km
    const v = fuseZone(CP, [near, far], model(150, 250))!;
    expect(v.kind).toBe("measured");
    expect(v.pm25).toBeGreaterThan(190);
    expect(v.pm25).toBeLessThan(200);
    expect(v.stations.map((s) => s.id)).toEqual(["near", "far"]);
    expect(v.stations[0].weight + v.stations[1].weight).toBeCloseTo(1, 1);
    expect(v.aqi).toBe(aqiFromConcentrations(v.pm25, v.pm10));
  });

  it("ignores stations beyond the radius and falls back to the model, labelled", () => {
    const v = fuseZone(CP, [station("gurgaon", 28.46, 77.03, 300, 400)], model(150, 250))!;
    expect(v.kind).toBe("modelled");
    expect(v.stations).toEqual([]);
    expect(v.pm25).toBe(150);
  });

  it("returns null with neither stations nor model", () => {
    expect(fuseZone(CP, [], null)).toBeNull();
  });

  it("fills a missing PM size from the model's PM10:PM2.5 ratio", () => {
    const v = fuseZone(CP, [station("pm25-only", 28.632, 77.217, 100)], model(100, 200))!;
    expect(v.pm10).toBe(200);
  });

  it("scales the CAMS forecast to the measured level, keeping its shape", () => {
    const v = fuseZone(CP, [station("s", 28.6315, 77.2167, 200, 400)], model(100, 200))!;
    expect(v.forecast).toHaveLength(24);
    expect(v.forecast[0].pm25).toBe(200); // 2× ratio
    expect(v.forecast[13].pm25).toBe(100); // model halves later, so does the forecast
  });

  it("bounds the bias correction so one odd station cannot explode the forecast", () => {
    const v = fuseZone(CP, [station("s", 28.6315, 77.2167, 900, 950)], model(50, 80))!;
    expect(v.forecast[0].pm25).toBe(150); // ratio clamped to 3
  });
});

describe("quality gates", () => {
  it("rejects sensor sentinels and stale or future readings", () => {
    expect(plausiblePm(998)).toBe(true);
    expect(plausiblePm(999.99)).toBe(false);
    expect(plausiblePm(0)).toBe(false);
    expect(plausiblePm(-3)).toBe(false);
    expect(isFresh("2026-11-29T03:00:00Z", NOW)).toBe(true);
    expect(isFresh("2026-11-29T01:00:00Z", NOW)).toBe(false);
    expect(isFresh("2026-11-29T06:00:00Z", NOW)).toBe(false);
  });

  it("prefers the primary source when two report from the same site", () => {
    const a = station("openaq:1", 28.6, 77.2, 100);
    const b = { ...station("cpcb:x", 28.6005, 77.2003, 120), source: "cpcb" as const };
    const c = { ...station("cpcb:y", 28.7, 77.1, 90), source: "cpcb" as const };
    expect(dedupeStations([a], [b, c]).map((s) => s.id)).toEqual(["openaq:1", "cpcb:y"]);
    // …but keeps the secondary's gas readings on the merged station.
    const withGas = { ...b, subIndex: { no2: 97 } };
    expect(dedupeStations([a], [withGas])[0].subIndex).toEqual({ no2: 97 });
  });
});

describe("CPCB parser", () => {
  it("parses IST timestamps", () => {
    expect(parseCpcbTime("29-11-2026 09:00:00")).toBe("2026-11-29T03:30:00.000Z");
    expect(parseCpcbTime("garbage")).toBeNull();
  });

  it("groups PM rows per station, accepts both field-name generations, drops NA and out-of-city rows", () => {
    const rows = [
      { station: "Anand Vihar, Delhi - DPCC", state: "Delhi", latitude: "28.647", longitude: "77.316", last_update: "29-11-2026 09:00:00", pollutant_id: "PM2.5", pollutant_avg: "350" },
      { station: "Anand Vihar, Delhi - DPCC", state: "Delhi", latitude: "28.647", longitude: "77.316", last_update: "29-11-2026 09:00:00", pollutant_id: "PM10", avg_value: "300" },
      { station: "Anand Vihar, Delhi - DPCC", state: "Delhi", latitude: "28.647", longitude: "77.316", last_update: "29-11-2026 09:00:00", pollutant_id: "NO2", pollutant_avg: "80" },
      { station: "ITO, Delhi - CPCB", state: "Delhi", latitude: "28.628", longitude: "77.241", last_update: "29-11-2026 09:00:00", pollutant_id: "PM2.5", pollutant_avg: "NA" },
      { station: "Faridabad", state: "Haryana", latitude: "28.41", longitude: "77.5", last_update: "29-11-2026 09:00:00", pollutant_id: "PM2.5", pollutant_avg: "200" },
    ];
    const out = parseCpcbRecords(rows);
    expect(out).toHaveLength(1);
    expect(out[0].name).toBe("Anand Vihar, Delhi - DPCC");
    // Sub-index 350 → PM2.5 concentration in the 121–250 band; 300 → PM10 ≈ 350.
    expect(out[0].pm25).toBeGreaterThan(121);
    expect(out[0].pm25).toBeLessThan(250);
    expect(out[0].pm10).toBe(350);
  });
});

describe("buildLiveSnapshot", () => {
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  const zones = [CP, { id: "z-an", geo: { lat: 28.6469, lon: 77.316 } }];
  const camsPoint = {
    current: { time: "2026-11-29T05:00", pm2_5: 150, pm10: 260 },
    hourly: { time: ["2026-11-29T05:00", "2026-11-29T06:00"], pm2_5: [150, 160], pm10: [260, 270] },
  };

  const fakeFetch = (opts: { openaqStatus?: number }) =>
    (async (input: string | URL | Request) => {
      const url = String(input);
      if (url.startsWith("https://air-quality-api.open-meteo.com")) return json([camsPoint, camsPoint]);
      if (url.startsWith("https://api.open-meteo.com")) {
        return json({ current: { time: "2026-11-29T05:00", temperature_2m: 18.4, wind_speed_10m: 1.2, wind_direction_10m: 300 } });
      }
      if (url.startsWith("https://api.openaq.org/v3/locations?")) {
        if (opts.openaqStatus) return json({ detail: "nope" }, opts.openaqStatus);
        return json({
          results: [
            {
              id: 8118,
              name: "Anand Vihar, Delhi - DPCC",
              isMonitor: true,
              isMobile: false,
              coordinates: { latitude: 28.6469, longitude: 77.3159 },
              datetimeLast: { utc: "2026-11-29T04:00:00Z" },
              sensors: [
                { id: 1, parameter: { name: "pm25", units: "µg/m³" } },
                { id: 2, parameter: { name: "pm10", units: "µg/m³" } },
                { id: 35, parameter: { name: "pm25", units: "µg/m³" } }, // retired sensor
              ],
            },
            { id: 9999, name: "Stale", isMonitor: true, coordinates: { latitude: 28.63, longitude: 77.21 }, datetimeLast: { utc: "2026-11-20T00:00:00Z" }, sensors: [{ id: 3, parameter: { name: "pm25" } }] },
          ],
        });
      }
      if (url === "https://api.openaq.org/v3/locations/8118/latest") {
        return json({
          results: [
            { sensorsId: 1, value: 240, datetime: { utc: "2026-11-29T04:00:00Z" } },
            { sensorsId: 2, value: 410, datetime: { utc: "2026-11-29T04:00:00Z" } },
            { sensorsId: 35, value: 999.0, datetime: { utc: "2018-02-21T21:15:00Z" } }, // must be ignored
          ],
        });
      }
      return json({}, 404);
    }) as typeof fetch;

  it("measures zones near a station, models the rest, and reports every source", async () => {
    const snap = await buildLiveSnapshot({ keys: { openaq: "k" }, pipeline: "local", fetchFn: fakeFetch({}), now: NOW, zones });
    const an = snap.zones.find((z) => z.zoneId === "z-an")!;
    const cp = snap.zones.find((z) => z.zoneId === "z-cp")!;
    expect(an.kind).toBe("measured");
    expect(an.pm25).toBe(240);
    expect(an.stations[0].name).toBe("Anand Vihar, Delhi - DPCC");
    expect(cp.kind).toBe("modelled"); // Anand Vihar is ~10 km away
    expect(snap.measuredZones).toBe(1);
    expect(snap.weather).toMatchObject({ windSpeed: 1.2, windFrom: 300 });
    expect(snap.sources.find((s) => s.id === "openaq")).toMatchObject({ ok: true, count: 1 });
    expect(snap.sources.find((s) => s.id === "cpcb")).toMatchObject({ ok: false, error: "no API key configured" });
  });

  it("keeps working on the model when a keyed source fails", async () => {
    const snap = await buildLiveSnapshot({ keys: { openaq: "bad" }, pipeline: "aws", fetchFn: fakeFetch({ openaqStatus: 401 }), now: NOW, zones });
    expect(snap.zones.every((z) => z.kind === "modelled")).toBe(true);
    expect(snap.sources.find((s) => s.id === "openaq")).toMatchObject({ ok: false, error: "HTTP 401" });
  });

  it("throws when nothing at all is available", async () => {
    const down = (async () => new Response("", { status: 503 })) as typeof fetch;
    await expect(buildLiveSnapshot({ keys: {}, pipeline: "local", fetchFn: down, now: NOW, zones })).rejects.toThrow(/No live air-quality source/);
  });
});
