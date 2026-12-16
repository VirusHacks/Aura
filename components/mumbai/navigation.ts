"use client";

/**
 * Camera navigation used by the dashboard (search, region menu, rankings).
 * The 3D scene publishes the loaded geography here, so panels can fly to
 * zones and landmarks without importing the WebGL bundle.
 */
import { create } from "zustand";
import { MUMBAI_ZONES, type MumbaiRegionId } from "@/data/mumbai-zones";
import { useMumbaiStore } from "@/store/mumbai-store";
import type { LandmarkGeo, ZoneGeo } from "../world/mumbai/assets";

export interface GeoIndex {
  zones: ZoneGeo[];
  landmarks: LandmarkGeo[];
  world: { minX: number; maxX: number; minZ: number; maxZ: number; width: number; depth: number };
  groundAt: (x: number, z: number) => number;
}

const useGeo = create<{ index: GeoIndex | null }>(() => ({ index: null }));

export const setGeoIndex = (index: GeoIndex) => useGeo.setState({ index });
export const useGeoIndex = () => useGeo((s) => s.index);
const geo = () => useGeo.getState().index;

export function flyToZone(id: string, select = true) {
  const z = geo()?.zones.find((q) => q.id === id);
  if (!z) return;
  if (select) useMumbaiStore.getState().select({ kind: "zone", id });
  useMumbaiStore.getState().flyTo({ target: [z.anchor[0], geo()!.groundAt(z.anchor[0], z.anchor[1]), z.anchor[1]], distance: Math.min(900, Math.max(280, z.radius * 2.6)), polar: 0.82 });
}

export function flyToLandmark(id: string) {
  const l = geo()?.landmarks.find((q) => q.id === id);
  if (!l) return;
  useMumbaiStore.getState().select({ kind: "landmark", id });
  useMumbaiStore.getState().flyTo({ target: [l.at[0], l.y, l.at[1]], distance: 90, polar: 0.95 });
}

export function flyToPoint(x: number, z: number, distance = 220) {
  const g = geo();
  if (!g) return;
  useMumbaiStore.getState().flyTo({ target: [x, g.groundAt(x, z), z], distance, polar: 0.85 });
}

export function flyToRegion(region: MumbaiRegionId) {
  const g = geo();
  if (!g) return;
  const ids = new Set(MUMBAI_ZONES.filter((z) => z.region === region).map((z) => z.id));
  const zs = g.zones.filter((z) => ids.has(z.id));
  if (!zs.length) return;
  const xs = zs.map((z) => z.anchor[0]);
  const zz = zs.map((z) => z.anchor[1]);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
  const cz = (Math.min(...zz) + Math.max(...zz)) / 2;
  const span = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...zz) - Math.min(...zz));
  useMumbaiStore.getState().select(null);
  useMumbaiStore.getState().flyTo({ target: [cx, 0, cz], distance: Math.min(3200, Math.max(700, span * 2.1)), polar: 0.72 });
}
