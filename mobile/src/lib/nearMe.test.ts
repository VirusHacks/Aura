import { describe, expect, it } from "vitest";
import { nearMe } from "./nearMe";

describe("nearMe", () => {
  it("returns the zone you are in", () => {
    expect(nearMe({ lat: 18.9067, lon: 72.8147 }, "mumbai")).toEqual({ zoneId: "mum-colaba", reason: "here" });
  });

  it("falls back to the city centre zone without a location", () => {
    const r = nearMe(null, "delhi");
    expect(r.reason).toBe("no-location");
    expect(r.zoneId).toMatch(/^z-/);
  });

  it("says outside, and shows the chosen city's centre, for a fix far from it", () => {
    const r = nearMe({ lat: 12.97, lon: 77.59 }, "mumbai");
    expect(r.reason).toBe("outside");
    expect(r.zoneId).toMatch(/^mum-/);
    expect(nearMe({ lat: 28.63, lon: 77.21 }, "mumbai").reason).toBe("outside");
  });
});
