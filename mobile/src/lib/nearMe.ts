/** Which zone the Air tab opens on: yours when you are in the city, else the city centre's. */
import type { CityId } from "@aura/lib/cities/registry";
import { COVERAGE_RADIUS_KM, distanceKm } from "@aura/lib/geo";
import type { GeoPoint } from "@aura/types/api";
import { cityCentre, zoneCatalog } from "./catalog";

export type NearReason = "here" | "no-location" | "outside";

function nearest(city: CityId, p: GeoPoint): { id: string; km: number } {
  let best = { id: "", km: Infinity };
  for (const z of zoneCatalog(city)) {
    const km = distanceKm(p, { lat: z.lat, lon: z.lon });
    if (km < best.km) best = { id: z.id, km };
  }
  return best;
}

export function nearMe(fix: GeoPoint | null, city: CityId): { zoneId: string; reason: NearReason } {
  if (fix) {
    const n = nearest(city, fix);
    if (n.km <= COVERAGE_RADIUS_KM) return { zoneId: n.id, reason: "here" };
  }
  return { zoneId: nearest(city, cityCentre(city)).id, reason: fix ? "outside" : "no-location" };
}
