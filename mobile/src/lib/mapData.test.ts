import { describe, expect, it } from "vitest";
import { getAqiBand, subIndex } from "@aura/lib/aqi";
import { cityView } from "./cityView";
import { UNAVAILABLE_COLOR, circleColor, mapStyleUrl, zonesGeoJson } from "./mapData";
import { NOW, snapshot, zoneValue } from "./testing";

const view = cityView("mumbai", snapshot("mumbai", [zoneValue("mum-colaba", 250)]), NOW, false);
const colaba = view.zones.find((z) => z.id === "mum-colaba")!;
const fort = view.zones.find((z) => z.id === "mum-fort")!;

describe("map data", () => {
  it("uses free OpenFreeMap styles, light and dark", () => {
    expect(mapStyleUrl(false)).toMatch(/^https:\/\/tiles\.openfreemap\.org\/styles\/positron/);
    expect(mapStyleUrl(true)).toMatch(/^https:\/\/tiles\.openfreemap\.org\/styles\//);
  });

  it("colours a zone by the AQI band of the chosen metric, grey when there is no value", () => {
    expect(circleColor(colaba, "aqi")).toBe(getAqiBand(250).color);
    expect(circleColor(fort, "aqi")).toBe(UNAVAILABLE_COLOR);
    expect(circleColor(colaba, "pm10")).toBe(getAqiBand(subIndex("PM10", colaba.pm10!)).color);
  });

  it("builds one point feature per zone with its colour, value and id", () => {
    const fc = zonesGeoJson(view.zones, "aqi", "mum-colaba");
    expect(fc.features).toHaveLength(51);
    const f = fc.features.find((x) => x.properties.id === "mum-colaba")!;
    expect(f.geometry.coordinates).toEqual([colaba.lon, colaba.lat]);
    expect(f.properties).toMatchObject({ color: getAqiBand(250).color, value: 250, selected: 1, available: 1 });
    expect(fc.features.find((x) => x.properties.id === "mum-fort")!.properties).toMatchObject({ value: null, available: 0, selected: 0 });
  });
});
