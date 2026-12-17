import { describe, expect, it } from "vitest";
import { forecastBars, istTime, timeAgo } from "./format";
import { NOW } from "./testing";

const ago = (min: number) => new Date(NOW.getTime() - min * 60_000).toISOString();

describe("format", () => {
  it("says how long ago, in plain words", () => {
    expect(timeAgo(ago(0.4), NOW)).toBe("just now");
    expect(timeAgo(ago(12), NOW)).toBe("12 min ago");
    expect(timeAgo(ago(185), NOW)).toBe("3 h ago");
    expect(timeAgo(ago(60 * 50), NOW)).toBe("2 d ago");
    expect(timeAgo(null, NOW)).toBe("never");
  });

  it("shows clock times in IST", () => {
    expect(istTime("2026-12-17T09:30:00.000Z")).toBe("15:00");
  });

  it("keeps the next 24 hours of a zone forecast, labelled by IST hour", () => {
    const forecast = Array.from({ length: 30 }, (_, h) => ({ time: new Date(NOW.getTime() + (h - 2) * 3600_000).toISOString(), aqi: 100 + h, pm25: 40 }));
    const bars = forecastBars(forecast, NOW);
    expect(bars).toHaveLength(24);
    expect(bars[0]).toEqual({ hour: "15", aqi: 102 });
    expect(forecastBars([], NOW)).toEqual([]);
  });
});
