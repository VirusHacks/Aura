/** What the zone map draws: a free basemap, and one coloured point per zone. */
import { getAqiBand } from "@aura/lib/aqi";
import { type AirMetric, metricIndex, metricValue } from "@aura/lib/cities/mumbai-air";
import type { ViewZone } from "./cityView";

/** Grey for "no value": never a band colour (the website draws these hatched grey). */
export const UNAVAILABLE_COLOR = "#9aa1ab";

/** OpenFreeMap: free vector tiles, no API key. Positron is close to the website's paper palette. */
export function mapStyleUrl(dark: boolean): string {
  return dark ? "https://tiles.openfreemap.org/styles/dark" : "https://tiles.openfreemap.org/styles/positron";
}

export function circleColor(zone: ViewZone, metric: AirMetric): string {
  const index = metricIndex(zone, metric);
  return index === null ? UNAVAILABLE_COLOR : getAqiBand(index).color;
}

export interface ZoneFeatureProps {
  id: string;
  name: string;
  color: string;
  value: number | null;
  /** 1/0 so map style expressions can filter on it. */
  available: 0 | 1;
  selected: 0 | 1;
}

export function zonesGeoJson(zones: readonly ViewZone[], metric: AirMetric, selectedId: string | null) {
  return {
    type: "FeatureCollection" as const,
    features: zones.map((z) => {
      const value = metricValue(z, metric);
      return {
        type: "Feature" as const,
        id: z.id,
        geometry: { type: "Point" as const, coordinates: [z.lon, z.lat] as [number, number] },
        properties: {
          id: z.id,
          name: z.name,
          color: circleColor(z, metric),
          value: value === null ? null : Math.round(value),
          available: value === null ? 0 : 1,
          selected: z.id === selectedId ? 1 : 0,
        } satisfies ZoneFeatureProps,
      };
    }),
  };
}
