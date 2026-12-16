/**
 * The cities the app knows about. Everything city-specific (live-data config,
 * routes, storage keys) is looked up by these ids, so a request for one city can
 * never be served another city's readings or coordinates.
 */
export const CITY_IDS = ["delhi", "mumbai"] as const;
export type CityId = (typeof CITY_IDS)[number];

export const DEFAULT_CITY: CityId = "delhi";

export interface CityInfo {
  id: CityId;
  name: string;
  /** Product line under the logo. */
  tagline: string;
  /** Full-screen 3D map route. */
  mapPath: string;
}

export const CITIES: Readonly<Record<CityId, CityInfo>> = {
  delhi: { id: "delhi", name: "Delhi", tagline: "DELHI AIR INTELLIGENCE", mapPath: "/map" },
  mumbai: { id: "mumbai", name: "Mumbai", tagline: "MUMBAI AIR INTELLIGENCE", mapPath: "/map/mumbai" },
};

export function isCityId(v: unknown): v is CityId {
  return typeof v === "string" && (CITY_IDS as readonly string[]).includes(v);
}

/**
 * City from a query parameter: absent means the default (Delhi, for existing
 * clients); anything else must be a known id, or the caller gets null and
 * should answer 400.
 */
export function cityFromParam(v: string | null | undefined): CityId | null {
  if (v === null || v === undefined || v === "") return DEFAULT_CITY;
  const id = v.trim().toLowerCase();
  return isCityId(id) ? id : null;
}
