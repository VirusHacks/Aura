/** Raster operations on world-aligned grids: polygon fill, strokes, distance transform, contours. */
import type { V2 } from "./osm.ts";

export class Grid {
  readonly size: number;
  readonly w: number;
  readonly h: number;
  readonly x0: number;
  readonly z0: number;
  readonly cell: number;
  constructor(w: number, h: number, x0: number, z0: number, cell: number) {
    this.w = w;
    this.h = h;
    this.x0 = x0;
    this.z0 = z0;
    this.cell = cell;
    this.size = w * h;
  }

  cx(x: number) {
    return (x - this.x0) / this.cell;
  }
  cz(z: number) {
    return (z - this.z0) / this.cell;
  }
  /** Cell index of a world point, or -1 outside. */
  index(x: number, z: number): number {
    const i = Math.floor(this.cx(x));
    const j = Math.floor(this.cz(z));
    return i < 0 || j < 0 || i >= this.w || j >= this.h ? -1 : j * this.w + i;
  }
  /** World centre of a cell. */
  centre(i: number): V2 {
    return [this.x0 + ((i % this.w) + 0.5) * this.cell, this.z0 + (Math.floor(i / this.w) + 0.5) * this.cell];
  }

  /** Even-odd scanline fill of a set of rings (outer + holes) in world units. */
  fill(rings: readonly (readonly V2[])[], fn: (i: number) => void) {
    type Edge = { y0: number; y1: number; x0: number; dxdy: number };
    const edges: Edge[] = [];
    let minY = Infinity;
    let maxY = -Infinity;
    for (const ring of rings) {
      for (let k = 0, n = ring.length; k < n; k++) {
        const a = ring[k];
        const b = ring[(k + 1) % n];
        const ax = this.cx(a[0]);
        const ay = this.cz(a[1]);
        const bx = this.cx(b[0]);
        const by = this.cz(b[1]);
        if (ay === by) continue;
        const [p, q] = ay < by ? [[ax, ay], [bx, by]] : [[bx, by], [ax, ay]];
        edges.push({ y0: p[1], y1: q[1], x0: p[0], dxdy: (q[0] - p[0]) / (q[1] - p[1]) });
        minY = Math.min(minY, p[1]);
        maxY = Math.max(maxY, q[1]);
      }
    }
    if (!edges.length) return;
    edges.sort((a, b) => a.y0 - b.y0);
    const rowStart = Math.max(0, Math.floor(minY));
    const rowEnd = Math.min(this.h - 1, Math.ceil(maxY));
    let next = 0;
    let active: Edge[] = [];
    const xs: number[] = [];
    for (let row = rowStart; row <= rowEnd; row++) {
      const yc = row + 0.5;
      while (next < edges.length && edges[next].y0 <= yc) active.push(edges[next++]);
      active = active.filter((e) => e.y1 > yc);
      xs.length = 0;
      for (const e of active) if (e.y0 <= yc) xs.push(e.x0 + (yc - e.y0) * e.dxdy);
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const c0 = Math.max(0, Math.ceil(xs[k] - 0.5));
        const c1 = Math.min(this.w - 1, Math.floor(xs[k + 1] - 0.5));
        const base = row * this.w;
        for (let c = c0; c <= c1; c++) fn(base + c);
      }
    }
  }

  /** 4-connected supercover line between two world points (no diagonal leaks). */
  line(a: V2, b: V2, fn: (i: number) => void) {
    let x = Math.floor(this.cx(a[0]));
    let y = Math.floor(this.cz(a[1]));
    const x1 = Math.floor(this.cx(b[0]));
    const y1 = Math.floor(this.cz(b[1]));
    const fx = this.cx(a[0]);
    const fy = this.cz(a[1]);
    const dx = this.cx(b[0]) - fx;
    const dy = this.cz(b[1]) - fy;
    const sx = Math.sign(dx);
    const sy = Math.sign(dy);
    const tdx = dx !== 0 ? Math.abs(1 / dx) : Infinity;
    const tdy = dy !== 0 ? Math.abs(1 / dy) : Infinity;
    let tx = dx > 0 ? (x + 1 - fx) * tdx : dx < 0 ? (fx - x) * tdx : Infinity;
    let ty = dy > 0 ? (y + 1 - fy) * tdy : dy < 0 ? (fy - y) * tdy : Infinity;
    const put = () => {
      if (x >= 0 && y >= 0 && x < this.w && y < this.h) fn(y * this.w + x);
    };
    put();
    let guard = 0;
    while ((x !== x1 || y !== y1) && guard++ < 100_000) {
      if (tx < ty) {
        tx += tdx;
        x += sx;
      } else {
        ty += tdy;
        y += sy;
      }
      put();
    }
  }

  /** Thick polyline: quads per segment plus square joins; thin lines fall back to supercover. */
  stroke(pts: readonly V2[], width: number, fn: (i: number) => void) {
    if (width <= this.cell * 1.1) {
      for (let k = 1; k < pts.length; k++) this.line(pts[k - 1], pts[k], fn);
      return;
    }
    const h = width / 2;
    for (let k = 1; k < pts.length; k++) {
      const a = pts[k - 1];
      const b = pts[k];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len === 0) continue;
      const nx = (-(b[1] - a[1]) / len) * h;
      const nz = ((b[0] - a[0]) / len) * h;
      const ex = ((b[0] - a[0]) / len) * h * 0.5;
      const ez = ((b[1] - a[1]) / len) * h * 0.5;
      this.fill(
        [
          [
            [a[0] + nx - ex, a[1] + nz - ez],
            [b[0] + nx + ex, b[1] + nz + ez],
            [b[0] - nx + ex, b[1] - nz + ez],
            [a[0] - nx - ex, a[1] - nz - ez],
          ],
        ],
        fn,
      );
    }
  }
}

/** Felzenszwalb–Huttenlocher squared distance transform of one row / column. */
function dt1d(f: Float32Array, n: number, d: Float32Array, v: Int32Array, z: Float32Array) {
  let k = 0;
  v[0] = 0;
  z[0] = -Infinity;
  z[1] = Infinity;
  const sep = (q: number, p: number) => (f[q] + q * q - (f[p] + p * p)) / (2 * q - 2 * p);
  for (let q = 1; q < n; q++) {
    let s = sep(q, v[k]);
    while (s <= z[k]) {
      k--;
      s = sep(q, v[k]);
    }
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = Infinity;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    const p = v[k];
    d[q] = (q - p) * (q - p) + f[p];
  }
}

/** Euclidean distance (in cells) from every cell to the nearest cell where `isSource` holds. */
export function distanceField(w: number, h: number, isSource: (i: number) => boolean, cap = 1e6): Float32Array {
  const INF = 1e12;
  const g = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) g[i] = isSource(i) ? 0 : INF;
  const n = Math.max(w, h);
  const f = new Float32Array(n);
  const d = new Float32Array(n);
  const v = new Int32Array(n);
  const z = new Float32Array(n + 2);
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) f[y] = g[y * w + x];
    dt1d(f, h, d, v, z);
    for (let y = 0; y < h; y++) g[y * w + x] = d[y];
  }
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) f[x] = g[row + x];
    dt1d(f, w, d, v, z);
    for (let x = 0; x < w; x++) g[row + x] = Math.min(cap, Math.sqrt(d[x]));
  }
  return g;
}

const SEG: Record<number, [number, number][]> = {
  // edges: 0 top, 1 right, 2 bottom, 3 left; corners tl=8 tr=4 br=2 bl=1
  1: [[3, 2]],
  2: [[2, 1]],
  3: [[3, 1]],
  4: [[0, 1]],
  5: [
    [3, 2],
    [0, 1],
  ],
  6: [[0, 2]],
  7: [[3, 0]],
  8: [[3, 0]],
  9: [[0, 2]],
  10: [
    [3, 0],
    [2, 1],
  ],
  11: [[0, 1]],
  12: [[3, 1]],
  13: [[2, 1]],
  14: [[3, 2]],
};

/** Marching-squares rings (in cell coordinates, cell centres at integers) around cells where `inside` holds. */
export function contourRings(w: number, h: number, inside: (x: number, y: number) => boolean): V2[][] {
  const at = (x: number, y: number) => (x >= 0 && y >= 0 && x < w && y < h && inside(x, y) ? 1 : 0);
  const pts = new Map<string, V2>();
  const adj = new Map<string, string[]>();
  const add = (p: V2) => {
    const k = `${p[0] * 2},${p[1] * 2}`;
    if (!pts.has(k)) pts.set(k, p);
    return k;
  };
  const link = (a: string, b: string) => {
    (adj.get(a) ?? adj.set(a, []).get(a)!).push(b);
    (adj.get(b) ?? adj.set(b, []).get(b)!).push(a);
  };
  for (let y = -1; y < h; y++) {
    for (let x = -1; x < w; x++) {
      const c = at(x, y) * 8 + at(x + 1, y) * 4 + at(x + 1, y + 1) * 2 + at(x, y + 1);
      const segs = SEG[c];
      if (!segs) continue;
      const edge = (e: number): V2 => (e === 0 ? [x + 0.5, y] : e === 1 ? [x + 1, y + 0.5] : e === 2 ? [x + 0.5, y + 1] : [x, y + 0.5]);
      for (const [a, b] of segs) link(add(edge(a)), add(edge(b)));
    }
  }
  const seen = new Set<string>();
  const rings: V2[][] = [];
  for (const start of adj.keys()) {
    if (seen.has(start)) continue;
    const ring: V2[] = [];
    let prev = "";
    let cur = start;
    let guard = 0;
    while (!seen.has(cur) && guard++ < 5_000_000) {
      seen.add(cur);
      ring.push(pts.get(cur)!);
      const next = (adj.get(cur) ?? []).find((n) => n !== prev && !seen.has(n));
      if (!next) break;
      prev = cur;
      cur = next;
    }
    if (ring.length >= 4) rings.push([...ring, ring[0]]);
  }
  return rings;
}
