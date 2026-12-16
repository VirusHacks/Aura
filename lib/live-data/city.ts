/**
 * Everything city-specific the live pipeline needs. Adding a city = one entry
 * here + its zone anchors (lat/lon) + the 3D layout; the ingestion, fusion,
 * forecast and fire code is city-agnostic.
 */
import { ZONE_GEO } from "../../data/delhi-geo";
import { MUMBAI_ZONES } from "../../data/mumbai-zones";
import type { CityId } from "../cities/registry";
import type { GeoPoint } from "../../types/api";

export interface BBox {
  minLat: number;
  maxLat: number;
  minLon: number;
  maxLon: number;
}

export interface CityConfig {
  id: CityId;
  name: string;
  /** Stations outside this box are ignored. */
  bbox: BBox;
  /** Weather reference point and centre for "near city" fire counts. */
  centre: GeoPoint;
  /** data.gov.in CPCB feed filter (`filters[state]`). */
  cpcbState: string;
  /** Optional finer filter (`filters[city]`) for states with several cities. */
  cpcbCity?: string;
  /** Upwind region scanned for satellite fire detections. */
  fireRegion: BBox & { label: string };
  /** Zone anchors: one WGS84 point per modelled zone. */
  zones: Readonly<Record<string, GeoPoint>>;
  /**
   * Where the CAMS model is sampled. Omitted: at every zone anchor (Delhi's
   * historical behaviour). Given: only at these points, each zone taking the
   * nearest, so a coarse model grid is not presented as neighbourhood detail.
   */
  modelPoints?: readonly GeoPoint[];
  /** Plain-language model resolution for provenance labels. */
  modelResolution: string;
  /** Station → zone search radius (km): a configurable default, not a validated constant. */
  stationRadiusKm: number;
}

export const DELHI: CityConfig = {
  id: "delhi",
  name: "Delhi",
  bbox: { minLat: 28.4, maxLat: 28.9, minLon: 76.83, maxLon: 77.35 },
  centre: { lat: 28.6315, lon: 77.2167 },
  cpcbState: "Delhi",
  // Post-monsoon crop-residue burning in Punjab & Haryana is upwind of Delhi on the prevailing north-westerlies.
  fireRegion: { minLat: 28.0, maxLat: 32.6, minLon: 73.8, maxLon: 77.9, label: "Punjab, Haryana & Delhi NCR" },
  zones: ZONE_GEO,
  modelResolution: "CAMS global model, ~0.4° (≈45 km) grid",
  stationRadiusKm: 6,
};

export const MUMBAI: CityConfig = {
  id: "mumbai",
  name: "Mumbai",
  bbox: { minLat: 18.88, maxLat: 19.29, minLon: 72.76, maxLon: 73.05 },
  centre: { lat: 19.076, lon: 72.8777 },
  cpcbState: "Maharashtra",
  cpcbCity: "Mumbai",
  fireRegion: { minLat: 18.3, maxLat: 19.9, minLon: 72.6, maxLon: 73.7, label: "Mumbai Metropolitan Region" },
  zones: Object.fromEntries(MUMBAI_ZONES.map((z) => [z.id, { lat: z.lat, lon: z.lon }])),
  // CAMS global is ~0.4°: eight samples along the island are already finer than the model.
  modelPoints: [18.93, 19.03, 19.13, 19.23].flatMap((lat) => [72.84, 72.93].map((lon) => ({ lat, lon }))),
  modelResolution: "CAMS global model, ~0.4° (≈45 km) grid: one value covers many neighbourhoods",
  stationRadiusKm: 6,
};

export const CITY_CONFIGS: Readonly<Record<CityId, CityConfig>> = { delhi: DELHI, mumbai: MUMBAI };

export function inBox(b: BBox, lat: number, lon: number): boolean {
  return lat >= b.minLat && lat <= b.maxLat && lon >= b.minLon && lon <= b.maxLon;
}
