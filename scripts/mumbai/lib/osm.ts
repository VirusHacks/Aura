/** OpenStreetMap (Overpass `out geom`) parsing helpers for the geography pipeline. */
import { existsSync, readFileSync } from "node:fs";
import { mumbaiToWorld } from "../../../lib/cities/mumbai-bounds.ts";

export type V2 = [number, number];

export interface OsmPoint {
  lat: number;
  lon: number;
}
export interface OsmNode {
  type: "node";
  id: number;
  lat: number;
  lon: number;
  tags?: Record<string, string>;
}
export interface OsmWay {
  type: "way";
  id: number;
  tags?: Record<string, string>;
  geometry?: (OsmPoint | null)[];
}
export interface OsmRelation {
  type: "relation";
  id: number;
  tags?: Record<string, string>;
  members?: { type: string; role: string; geometry?: (OsmPoint | null)[] }[];
}
export type OsmElement = OsmNode | OsmWay | OsmRelation;

export function loadElements(file: string): OsmElement[] {
  if (!existsSync(file)) {
    console.warn(`  (missing ${file}; layer skipped)`);
    return [];
  }
  return (JSON.parse(readFileSync(file, "utf8")) as { elements?: OsmElement[] }).elements ?? [];
}

export const toWorld = (pts: readonly (OsmPoint | null)[]): V2[] =>
  pts.filter((p): p is OsmPoint => p !== null).map((p) => mumbaiToWorld(p.lat, p.lon));

const key = (p: V2) => `${p[0].toFixed(3)},${p[1].toFixed(3)}`;

/** Joins way fragments (multipolygon members) into closed rings by matching end points. */
export function stitchRings(fragments: V2[][]): V2[][] {
  const pool = fragments.filter((f) => f.length >= 2).map((f) => [...f]);
  const rings: V2[][] = [];
  while (pool.length > 0) {
    const ring = pool.pop()!;
    let guard = 0;
    while (key(ring[0]) !== key(ring[ring.length - 1]) && guard++ < 10_000) {
      const end = key(ring[ring.length - 1]);
      const i = pool.findIndex((f) => key(f[0]) === end || key(f[f.length - 1]) === end);
      if (i < 0) break;
      const next = pool.splice(i, 1)[0];
      if (key(next[0]) !== end) next.reverse();
      ring.push(...next.slice(1));
    }
    if (ring.length >= 4 && key(ring[0]) === key(ring[ring.length - 1])) rings.push(ring);
  }
  return rings;
}

/** Outer and inner rings of an area element (closed way or multipolygon relation), in world units. */
export function areaRings(e: OsmElement): { outers: V2[][]; inners: V2[][] } {
  if (e.type === "way") {
    const ring = toWorld(e.geometry ?? []);
    if (ring.length < 4 || key(ring[0]) !== key(ring[ring.length - 1])) return { outers: [], inners: [] };
    return { outers: [ring], inners: [] };
  }
  if (e.type === "relation") {
    const ways = (e.members ?? []).filter((m) => m.type === "way" && m.geometry);
    const outers = stitchRings(ways.filter((m) => m.role !== "inner").map((m) => toWorld(m.geometry!)));
    const inners = stitchRings(ways.filter((m) => m.role === "inner").map((m) => toWorld(m.geometry!)));
    return { outers, inners };
  }
  return { outers: [], inners: [] };
}

export function signedArea(ring: readonly V2[]): number {
  let a = 0;
  for (let i = 0, n = ring.length; i < n; i++) {
    const p = ring[i];
    const q = ring[(i + 1) % n];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a / 2;
}

export function centroid(ring: readonly V2[]): V2 {
  let x = 0;
  let z = 0;
  const n = ring.length;
  for (const p of ring) {
    x += p[0];
    z += p[1];
  }
  return [x / n, z / n];
}

function perpDist(p: V2, a: V2, b: V2): number {
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const l2 = dx * dx + dz * dz;
  if (l2 === 0) return Math.hypot(p[0] - a[0], p[1] - a[1]);
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l2));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dz));
}

/** Douglas–Peucker simplification of an open polyline. */
export function simplifyLine(pts: readonly V2[], eps: number): V2[] {
  if (pts.length <= 2) return [...pts];
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    let best = -1;
    let bestD = eps;
    for (let i = a + 1; i < b; i++) {
      const d = perpDist(pts[i], pts[a], pts[b]);
      if (d > bestD) {
        bestD = d;
        best = i;
      }
    }
    if (best >= 0) {
      keep[best] = 1;
      stack.push([a, best], [best, b]);
    }
  }
  return pts.filter((_, i) => keep[i]);
}

/** Simplifies a closed ring (first point == last point) and drops the duplicate closing point. */
export function simplifyRing(ring: readonly V2[], eps: number): V2[] {
  const open = key(ring[0]) === key(ring[ring.length - 1]) ? ring.slice(0, -1) : [...ring];
  if (open.length <= 4) return open;
  // Split at the farthest point from the start so DP has a stable chord.
  let far = 0;
  let farD = -1;
  for (let i = 1; i < open.length; i++) {
    const d = Math.hypot(open[i][0] - open[0][0], open[i][1] - open[0][1]);
    if (d > farD) {
      farD = d;
      far = i;
    }
  }
  const a = simplifyLine(open.slice(0, far + 1), eps);
  const b = simplifyLine([...open.slice(far), open[0]], eps);
  return [...a.slice(0, -1), ...b.slice(0, -1)];
}

export function lineLength(pts: readonly V2[]): number {
  let l = 0;
  for (let i = 1; i < pts.length; i++) l += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  return l;
}

export function pointInRing(x: number, z: number, ring: readonly V2[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i];
    const [xj, zj] = ring[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

/** Deterministic 0–1 hash of an integer (stable estimated heights between runs). */
export function hash01(n: number, salt = 0): number {
  let h = (n ^ (salt * 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

export function parseMetres(v: string | undefined): number | null {
  if (!v) return null;
  const m = v.replace(",", ".").match(/^\s*(\d+(?:\.\d+)?)\s*(m|meters|metres)?\s*$/i);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) && n > 0 && n < 900 ? n : null;
}

export function parseLevels(v: string | undefined): number | null {
  if (!v) return null;
  const n = Number(v.split(";")[0].replace(",", "."));
  return Number.isFinite(n) && n > 0 && n < 140 ? n : null;
}
