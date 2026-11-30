/**
 * Everything city-specific the live pipeline needs. Adding a city = one entry
 * here + its zone anchors (lat/lon) + the 3D layout; the ingestion, fusion,
 * forecast and fire code is city-agnostic.
 */
import { ZONE_GEO } from "../../data/delhi-geo";
import type { GeoPoint } from "../../types/api";

export interface BBox {
  minLat: number;
  maxLat: number;
  minLon: number;
  maxLon: number;
}

export interface CityConfig {
  id: string;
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
};

export function inBox(b: BBox, lat: number, lon: number): boolean {
  return lat >= b.minLat && lat <= b.maxLat && lon >= b.minLon && lon <= b.maxLon;
}
