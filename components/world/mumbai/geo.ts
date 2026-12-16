import * as THREE from "three";
import { terrainHeight, type TerrainGrid } from "@/lib/cities/mumbai-bounds";

/** Ground height in world units; never below the land surface floor used by the renderer. */
export function groundY(t: TerrainGrid, x: number, z: number): number {
  return Math.max(0.1, terrainHeight(t, x, z));
}

/** Arc-length sampler over a flat [x, y, z, …] polyline. */
export class Polyline {
  readonly pts: Float32Array;
  readonly cum: Float32Array;
  readonly length: number;
  constructor(flat: ArrayLike<number>) {
    this.pts = Float32Array.from(flat);
    const n = this.pts.length / 3;
    this.cum = new Float32Array(n);
    for (let i = 1; i < n; i++) {
      const dx = this.pts[i * 3] - this.pts[i * 3 - 3];
      const dz = this.pts[i * 3 + 2] - this.pts[i * 3 - 1];
      this.cum[i] = this.cum[i - 1] + Math.hypot(dx, dz);
    }
    this.length = n > 0 ? this.cum[n - 1] : 0;
  }
  /** Position at distance `s` (clamped) and the unit tangent there. */
  at(s: number, pos: THREE.Vector3, tangent?: THREE.Vector3): void {
    const n = this.cum.length;
    const d = Math.min(this.length, Math.max(0, s));
    let lo = 0;
    let hi = n - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (this.cum[mid] <= d) lo = mid;
      else hi = mid;
    }
    const seg = this.cum[hi] - this.cum[lo] || 1;
    const k = (d - this.cum[lo]) / seg;
    const a = lo * 3;
    const b = hi * 3;
    pos.set(
      this.pts[a] + (this.pts[b] - this.pts[a]) * k,
      this.pts[a + 1] + (this.pts[b + 1] - this.pts[a + 1]) * k,
      this.pts[a + 2] + (this.pts[b + 2] - this.pts[a + 2]) * k,
    );
    if (tangent) tangent.set(this.pts[b] - this.pts[a], this.pts[b + 1] - this.pts[a + 1], this.pts[b + 2] - this.pts[a + 2]).normalize();
  }
}

/** Deterministic pseudo-random in [0, 1). */
export function rand(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

/** Zone index (1-based, 0 = none) at a world point, from the CPU copy of the zone raster. */
export function zoneIndexAt(raster: { data: Uint8Array; cols: number; rows: number; x0: number; z0: number; cell: number }, x: number, z: number): number {
  const c = Math.floor((x - raster.x0) / raster.cell);
  const r = Math.floor((z - raster.z0) / raster.cell);
  if (c < 0 || r < 0 || c >= raster.cols || r >= raster.rows) return 0;
  return raster.data[r * raster.cols + c];
}
