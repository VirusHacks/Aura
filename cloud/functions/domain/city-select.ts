/**
 * Which city a request is about. A trip records its city once, from these
 * hints, and every later position, alert and route uses that city, so one
 * city's request is never answered with another city's zones or readings.
 */
import { DEMO_DATASET } from "../../../data/demo-zones";
import { ZONE_GEO } from "../../../data/delhi-geo";
import { MUMBAI_ZONES } from "../../../data/mumbai-zones";
import { CITY_IDS, type CityId, DEFAULT_CITY, cityFromParam } from "../../../lib/cities/registry";
import { distanceKm } from "../../../lib/geo";
import { CITY_CONFIGS } from "../../../lib/live-data/city";
import type { GeoPoint } from "../../../types/api";
import { badRequest } from "../shared/errors";

const ZONE_CITY = new Map<string, CityId>([
  ...DEMO_DATASET.zones.map((z) => [z.id, "delhi"] as const),
  ...MUMBAI_ZONES.map((z) => [z.id, "mumbai"] as const),
]);

const ANCHORS: { city: CityId; geo: GeoPoint }[] = [
  ...Object.values(ZONE_GEO).map((geo) => ({ city: "delhi" as const, geo })),
  ...MUMBAI_ZONES.map((z) => ({ city: "mumbai" as const, geo: { lat: z.lat, lon: z.lon } })),
];

/** The city a zone id belongs to, or null for an unknown id. */
export function cityOfZone(zoneId: string): CityId | null {
  return ZONE_CITY.get(zoneId) ?? null;
}

/** The city whose bounding box holds the fix; outside every box, the city with the nearest zone anchor. */
export function cityOfPoint(geo: GeoPoint): CityId {
  for (const id of CITY_IDS) {
    const b = CITY_CONFIGS[id].bbox;
    if (geo.lat >= b.minLat && geo.lat <= b.maxLat && geo.lon >= b.minLon && geo.lon <= b.maxLon) return id;
  }
  let best = { city: DEFAULT_CITY, km: Infinity };
  for (const a of ANCHORS) {
    const km = distanceKm(geo, a.geo);
    if (km < best.km) best = { city: a.city, km };
  }
  return best.city;
}

/**
 * The city from, in order: an explicit id, then zone ids, then a GPS fix, else
 * Delhi. Zone ids from two cities, or ones that contradict the explicit id, are
 * a 400. Unknown zone ids are ignored here; the caller rejects them.
 */
export function resolveCity(hints: { explicit?: string | null; zoneIds?: (string | null | undefined)[]; geo?: GeoPoint | null }): CityId {
  let explicit: CityId | null = null;
  if (hints.explicit !== undefined && hints.explicit !== null && hints.explicit !== "") {
    explicit = cityFromParam(hints.explicit) ?? badRequest("Unknown city");
  }
  const fromZones = new Set<CityId>();
  for (const z of hints.zoneIds ?? []) {
    const c = z ? cityOfZone(z) : null;
    if (c) fromZones.add(c);
  }
  if (fromZones.size > 1 || (explicit && fromZones.size === 1 && !fromZones.has(explicit))) badRequest("Zones from different cities");
  if (explicit) return explicit;
  if (fromZones.size === 1) return [...fromZones][0];
  if (hints.geo) return cityOfPoint(hints.geo);
  return DEFAULT_CITY;
}
