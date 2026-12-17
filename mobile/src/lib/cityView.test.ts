import { describe, expect, it } from "vitest";
import { MUMBAI_ZONES } from "@aura/data/mumbai-zones";
import type { LiveHistoryPoint } from "@aura/types/live";
import { cityTrend, cityView } from "./cityView";
import { zoneCatalog } from "./catalog";
import { NOW, snapshot, zoneValue } from "./testing";

describe("cityView", () => {
  it("labels a fresh snapshot LIVE with per-zone provenance from the website's rules", () => {
    const v = cityView("mumbai", snapshot("mumbai", [zoneValue("mum-colaba", 180), zoneValue("mum-fort", 90, "modelled")]), NOW, false);
    expect(v.status).toBe("LIVE");
    const colaba = v.zones.find((z) => z.id === "mum-colaba")!;
    expect(colaba).toMatchObject({ name: "Colaba", aqi: 180, provenance: "OBSERVED" });
    expect(v.zones.find((z) => z.id === "mum-fort")!.provenance).toBe("MODELLED");
    expect(v.zones.find((z) => z.id === "mum-worli")!).toMatchObject({ provenance: "UNAVAILABLE", aqi: null });
  });

  it("labels a snapshot older than 90 minutes, or one from the device cache, CACHED", () => {
    const old = cityView("delhi", snapshot("delhi", [zoneValue("z-cc", 300)], new Date(NOW.getTime() - 91 * 60_000)), NOW, false);
    expect(old.status).toBe("CACHED");
    const cached = cityView("delhi", snapshot("delhi", [zoneValue("z-cc", 300)]), NOW, true);
    expect(cached.status).toBe("CACHED");
  });

  it("is UNAVAILABLE with every zone unavailable when there is no snapshot", () => {
    const v = cityView("mumbai", null, NOW, false);
    expect(v.status).toBe("UNAVAILABLE");
    expect(v.zones.every((z) => z.provenance === "UNAVAILABLE" && z.aqi === null)).toBe(true);
    expect(v.kpis.avgAqi).toBeNull();
  });

  it("covers every zone of each city", () => {
    expect(cityView("mumbai", null, NOW, false).zones).toHaveLength(51);
    expect(cityView("delhi", null, NOW, false).zones).toHaveLength(17);
    expect(zoneCatalog("mumbai").map((z) => z.id)).toEqual(MUMBAI_ZONES.map((z) => z.id));
  });

  it("averages history points into a city trend, skipping zones of other cities", () => {
    const points: LiveHistoryPoint[] = [
      { time: "2026-12-17T07:00:00.000Z", zones: { "z-cc": { aqi: 200, pm25: 90, pm10: 200, kind: "measured" as const }, "z-cp": { aqi: 100, pm25: 40, pm10: 100, kind: "measured" as const } } },
      { time: "2026-12-17T08:00:00.000Z", zones: { "z-cc": { aqi: 300, pm25: 140, pm10: 300, kind: "measured" as const }, "mum-colaba": { aqi: 50, pm25: 20, pm10: 50, kind: "measured" as const } } },
    ];
    expect(cityTrend("delhi", points)).toEqual([
      { time: "2026-12-17T07:00:00.000Z", aqi: 150 },
      { time: "2026-12-17T08:00:00.000Z", aqi: 300 },
    ]);
  });
});
