/**
 * Loads the pre-built Mumbai geography (public/geo/mumbai, made offline by
 * scripts/mumbai/build-assets.ts). Nothing is downloaded from map providers at
 * runtime: the browser only fetches these static files, once, and building
 * tiles on demand as the camera moves.
 */
import * as THREE from "three";
import { unpackGeoBin, type BinArray } from "@/lib/cities/geo-bin";
import type { TerrainGrid } from "@/lib/cities/mumbai-bounds";
import { useMumbaiStore } from "@/store/mumbai-store";

export const GEO_BASE = "/geo/mumbai";

export type V2 = [number, number];

export interface MumbaiMeta {
  world: { minX: number; maxX: number; minZ: number; maxZ: number; width: number; depth: number };
  ground: { width: number; height: number; cell: number; shoreScale: number };
  tile: { size: number; cols: number; rows: number; index: { id: string; c: number; r: number; centre: V2; buildings: number; bytes: number }[] };
  counts: Record<string, number>;
  attribution: string[];
  notes: string[];
  generatedAt: string;
}

export interface ZoneGeo {
  id: string;
  index: number;
  anchor: V2;
  centroid: V2;
  areaKm2: number;
  radius: number;
  labelY: number;
  boundary: V2[][];
  neighbours: string[];
}

export interface ZonesFile {
  cell: number;
  cols: number;
  rows: number;
  x0: number;
  z0: number;
  method: string;
  zones: ZoneGeo[];
}

export interface TransitRoute {
  id: string;
  name: string;
  line: string;
  kind: "suburban" | "metro" | "monorail";
  color: string;
  /** Flat x, y, z. */
  path: number[];
  length: number;
  stops: { name: string; s: number }[];
}

export interface TransitFile {
  routes: TransitRoute[];
  stations: { name: string; kind: TransitRoute["kind"]; at: V2 }[];
  lanes: { cls: string; oneway: boolean; pts: number[]; bridge: boolean; name: string }[];
}

export interface LandmarkGeo {
  id: string;
  name: string;
  kind: string;
  zone: string;
  description: string;
  at: V2;
  y: number;
  verified: boolean;
  osm: string | null;
}

export interface LandmarksFile {
  landmarks: LandmarkGeo[];
  seaLink: number[][];
  runways: { ref: string; width: number; pts: number[] }[];
}

export interface MaritimeFile {
  routes: { id: string; kind: "ferry" | "cargo" | "fishing"; name: string; path: number[] }[];
  anchorages: V2[];
}

export interface GeoBin {
  header: Record<string, unknown>;
  arrays: Record<string, BinArray>;
}

export interface MumbaiAssets {
  meta: MumbaiMeta;
  zones: ZonesFile;
  transit: TransitFile;
  landmarks: LandmarksFile;
  maritime: MaritimeFile;
  terrain: TerrainGrid;
  ground: THREE.Texture;
  shore: THREE.Texture;
  zoneIds: THREE.DataTexture;
  roads: GeoBin;
  rail: GeoBin;
  coast: GeoBin;
  lakes: GeoBin;
  buildingsFar: GeoBin;
  treesFar: GeoBin;
}

let pending: Promise<MumbaiAssets> | null = null;

async function getJson<T>(name: string): Promise<T> {
  const res = await fetch(`${GEO_BASE}/${name}`);
  if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
  return (await res.json()) as T;
}

export async function getBin(name: string, signal?: AbortSignal): Promise<GeoBin> {
  const res = await fetch(`${GEO_BASE}/${name}`, { signal });
  if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
  return unpackGeoBin(await res.arrayBuffer());
}

async function getImage(name: string): Promise<ImageBitmap | HTMLImageElement> {
  const res = await fetch(`${GEO_BASE}/${name}`);
  if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
  const blob = await res.blob();
  if (typeof createImageBitmap === "function") return createImageBitmap(blob, { imageOrientation: "flipY", premultiplyAlpha: "none", colorSpaceConversion: "none" });
  const img = new Image();
  img.src = URL.createObjectURL(blob);
  await img.decode();
  return img;
}

/** Decodes a greyscale PNG into bytes (for the zone-id raster, which must not be filtered). */
async function getGreyBytes(name: string): Promise<{ data: Uint8Array; width: number; height: number }> {
  const res = await fetch(`${GEO_BASE}/${name}`);
  if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
  const bmp = await createImageBitmap(await res.blob(), { premultiplyAlpha: "none", colorSpaceConversion: "none" });
  const canvas = document.createElement("canvas");
  canvas.width = bmp.width;
  canvas.height = bmp.height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(bmp, 0, 0);
  const rgba = ctx.getImageData(0, 0, bmp.width, bmp.height).data;
  const data = new Uint8Array(bmp.width * bmp.height);
  for (let i = 0; i < data.length; i++) data[i] = rgba[i * 4];
  return { data, width: bmp.width, height: bmp.height };
}

function texture(img: ImageBitmap | HTMLImageElement, srgb: boolean, maxAniso = 8) {
  const t = new THREE.Texture(img);
  t.flipY = !(img instanceof ImageBitmap);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = maxAniso;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

/** Loads every always-on asset once (shared by remounts), reporting progress to the store. */
export function loadMumbaiAssets(opts: { smallScreen: boolean }): Promise<MumbaiAssets> {
  if (pending) return pending;
  const setAssets = useMumbaiStore.getState().setAssets;
  const jobs = 15;
  let done = 0;
  setAssets({ loaded: 0, total: jobs, ready: false, error: null });
  const step = <T,>(p: Promise<T>) =>
    p.then((v) => {
      done++;
      setAssets({ loaded: done });
      return v;
    });
  pending = (async () => {
    const [meta, zones, transit, landmarks, maritime, terrainBin, ground, shore, zoneIds, roads, rail, coast, lakes, buildingsFar, treesFar] = await Promise.all([
      step(getJson<MumbaiMeta>("meta.json")),
      step(getJson<ZonesFile>("zones.json")),
      step(getJson<TransitFile>("transit.json")),
      step(getJson<LandmarksFile>("landmarks.json")),
      step(getJson<MaritimeFile>("maritime.json")),
      step(getBin("terrain.bin")),
      step(getImage(opts.smallScreen ? "ground-2k.png" : "ground.png")),
      step(getImage("shore.png")),
      step(getGreyBytes("zones.png")),
      step(getBin("roads.bin")),
      step(getBin("rail.bin")),
      step(getBin("coast.bin")),
      step(getBin("lakes.bin")),
      step(getBin("buildings-far.bin")),
      step(getBin("trees-far.bin")),
    ]);
    const h = terrainBin.header as { cols: number; rows: number; x0: number; z0: number; cell: number };
    const terrain: TerrainGrid = { cols: h.cols, rows: h.rows, x0: h.x0, z0: h.z0, cell: h.cell, heights: terrainBin.arrays.heights as Int16Array };
    // PNG rows run north→south (z increasing); the zone texture is sampled with the same orientation.
    const zt = new THREE.DataTexture(zoneIds.data, zoneIds.width, zoneIds.height, THREE.RedFormat, THREE.UnsignedByteType);
    zt.minFilter = zt.magFilter = THREE.NearestFilter;
    zt.flipY = false;
    zt.needsUpdate = true;
    setAssets({ ready: true });
    return {
      meta,
      zones,
      transit,
      landmarks,
      maritime,
      terrain,
      ground: texture(ground, true, 8),
      shore: texture(shore, false, 4),
      zoneIds: zt,
      roads,
      rail,
      coast,
      lakes,
      buildingsFar,
      treesFar,
    };
  })().catch((err: unknown) => {
    pending = null;
    setAssets({ error: err instanceof Error ? err.message : String(err) });
    throw err;
  });
  return pending;
}
