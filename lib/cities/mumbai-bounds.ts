/**
 * Geographic extent of the Mumbai world, shared by the offline geography
 * pipeline (scripts/mumbai) and the app. Kept dependency-free so Node can run
 * the pipeline scripts directly.
 */

/** Everything drawn: Greater Mumbai, the harbour, Thane Creek and the mainland edge (Atal Setu landfall). */
export const MUMBAI_GEO_BOUNDS = { minLat: 18.88, maxLat: 19.29, minLon: 72.76, maxLon: 73.05 } as const;

/** Where OSM building footprints are extracted: Greater Mumbai only (the mainland is context). */
export const MUMBAI_BUILDING_BOUNDS = { minLat: 18.88, maxLat: 19.28, minLon: 72.76, maxLon: 73.0 } as const;

/** Projection origin. World units are metres / METRES_PER_UNIT; +X is east, −Z is north. */
export const MUMBAI_ORIGIN = { lat: 19.07, lon: 72.88 } as const;
export const METRES_PER_UNIT = 10;

const M_PER_DEG_LAT = 110_574;
const M_PER_DEG_LON = 111_320 * Math.cos((MUMBAI_ORIGIN.lat * Math.PI) / 180);

/** Local equirectangular projection (error < 0.2 % over the city): WGS84 → world units. */
export function mumbaiToWorld(lat: number, lon: number): [number, number] {
  return [((lon - MUMBAI_ORIGIN.lon) * M_PER_DEG_LON) / METRES_PER_UNIT, (-(lat - MUMBAI_ORIGIN.lat) * M_PER_DEG_LAT) / METRES_PER_UNIT];
}

/** Inverse of mumbaiToWorld. */
export function mumbaiToGeo(x: number, z: number): { lat: number; lon: number } {
  return { lat: MUMBAI_ORIGIN.lat - (z * METRES_PER_UNIT) / M_PER_DEG_LAT, lon: MUMBAI_ORIGIN.lon + (x * METRES_PER_UNIT) / M_PER_DEG_LON };
}

/** The drawn world in world units (x east, z south). */
export const MUMBAI_WORLD = (() => {
  const [minX, minZ] = mumbaiToWorld(MUMBAI_GEO_BOUNDS.maxLat, MUMBAI_GEO_BOUNDS.minLon);
  const [maxX, maxZ] = mumbaiToWorld(MUMBAI_GEO_BOUNDS.minLat, MUMBAI_GEO_BOUNDS.maxLon);
  return { minX, maxX, minZ, maxZ, width: maxX - minX, depth: maxZ - minZ };
})();

/** Hills are drawn 1.5× taller than life so Mumbai's low relief reads at city scale (buildings stay true height). */
export const TERRAIN_EXAGGERATION = 1.5;

export interface TerrainGrid {
  cols: number;
  rows: number;
  /** World position of sample (0, 0). */
  x0: number;
  z0: number;
  /** World units between samples. */
  cell: number;
  /** Terrain height in decimetres above sea level, row-major (rows along z). */
  heights: Int16Array;
}

/** Bilinear terrain height in world units (exaggerated). Used by the pipeline and the renderer alike. */
export function terrainHeight(g: TerrainGrid, x: number, z: number): number {
  const fx = Math.min(g.cols - 1.0001, Math.max(0, (x - g.x0) / g.cell));
  const fz = Math.min(g.rows - 1.0001, Math.max(0, (z - g.z0) / g.cell));
  const ix = Math.floor(fx);
  const iz = Math.floor(fz);
  const tx = fx - ix;
  const tz = fz - iz;
  const i = iz * g.cols + ix;
  const h = g.heights;
  const top = h[i] * (1 - tx) + h[i + 1] * tx;
  const bottom = h[i + g.cols] * (1 - tx) + h[i + g.cols + 1] * tx;
  return ((top * (1 - tz) + bottom * tz) / 10 / METRES_PER_UNIT) * TERRAIN_EXAGGERATION;
}
