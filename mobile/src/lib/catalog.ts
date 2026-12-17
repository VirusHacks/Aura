/**
 * Every zone of a city with its name, region and WGS84 anchor, from the
 * website's own data files, so lists and maps draw before the network answers.
 */
import { ZONE_GEO } from "@aura/data/delhi-geo";
import { DEMO_DATASET } from "@aura/data/demo-zones";
import { MUMBAI_REGIONS, MUMBAI_ZONES } from "@aura/data/mumbai-zones";
import { REGION_LABEL } from "@aura/lib/formatting";
import type { CityId } from "@aura/lib/cities/registry";
import { CITY_CONFIGS } from "@aura/lib/live-data/city";
import type { GeoPoint } from "@aura/types/api";
import type { RegionId } from "@aura/types/air-quality";

export interface CatalogZone {
  id: string;
  name: string;
  /** Region display name, e.g. "Central Delhi" or "South Mumbai". */
  region: string;
  lat: number;
  lon: number;
}

const DELHI: CatalogZone[] = DEMO_DATASET.zones
  .filter((z) => ZONE_GEO[z.id])
  .map((z) => ({ id: z.id, name: z.name, region: REGION_LABEL[z.region as RegionId] ?? z.region, lat: ZONE_GEO[z.id].lat, lon: ZONE_GEO[z.id].lon }));

const MUMBAI_REGION_NAME = new Map(MUMBAI_REGIONS.map((r) => [r.id, r.name]));
const MUMBAI: CatalogZone[] = MUMBAI_ZONES.map((z) => ({ id: z.id, name: z.name, region: MUMBAI_REGION_NAME.get(z.region) ?? z.region, lat: z.lat, lon: z.lon }));

export function zoneCatalog(city: CityId): CatalogZone[] {
  return city === "mumbai" ? MUMBAI : DELHI;
}

export function cityCentre(city: CityId): GeoPoint {
  return CITY_CONFIGS[city].centre;
}

/** [west, south, east, north] around every zone anchor, with a margin. */
export function cityBounds(city: CityId, marginDeg = 0.02): [number, number, number, number] {
  const zones = zoneCatalog(city);
  return [
    Math.min(...zones.map((z) => z.lon)) - marginDeg,
    Math.min(...zones.map((z) => z.lat)) - marginDeg,
    Math.max(...zones.map((z) => z.lon)) + marginDeg,
    Math.max(...zones.map((z) => z.lat)) + marginDeg,
  ];
}
