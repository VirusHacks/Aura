/** Mesh builders for the geography pipeline: extruded buildings and road / rail ribbons. */
import { ShapeUtils, Vector2 } from "three";
import { signedArea, type V2 } from "./osm.ts";

/** Growable typed buffer. */
export class Buf<T extends Float32Array | Int16Array | Uint32Array | Uint16Array | Uint8Array> {
  private data: T;
  private readonly Ctor: new (n: number) => T;
  length = 0;
  constructor(Ctor: new (n: number) => T) {
    this.Ctor = Ctor;
    this.data = new Ctor(1024);
  }
  push(...v: number[]) {
    if (this.length + v.length > this.data.length) {
      const next = new this.Ctor(Math.max(this.data.length * 2, this.length + v.length));
      next.set(this.data);
      this.data = next;
    }
    for (const x of v) this.data[this.length++] = x;
  }
  get count() {
    return this.length;
  }
  out(): T {
    return this.data.slice(0, this.length) as T;
  }
}

export interface BuildingInput {
  outer: V2[];
  holes: V2[][];
  base: number;
  top: number;
  style: number;
  shade: number;
}

/**
 * Extruded footprints (walls + triangulated flat roof). Positions are stored as
 * Int16 relative to `origin` (scaled), shading normals come from screen-space
 * derivatives in the shader (flat shading), so no normal attribute is needed.
 */
export class BuildingMesh {
  pos = new Buf(Int16Array);
  attr = new Buf(Uint8Array);
  idx = new Buf(Uint32Array);
  /** First triangle of each building (for picking). */
  triStart = new Buf(Uint32Array);
  verts = 0;
  readonly origin: V2;
  readonly scaleXZ: number;
  readonly scaleY: number;
  constructor(origin: V2, scaleXZ: number, scaleY: number) {
    this.origin = origin;
    this.scaleXZ = scaleXZ;
    this.scaleY = scaleY;
  }

  private vert(x: number, y: number, z: number, style: number, shade: number) {
    this.pos.push(
      Math.round((x - this.origin[0]) / this.scaleXZ),
      Math.round(y / this.scaleY),
      Math.round((z - this.origin[1]) / this.scaleXZ),
    );
    this.attr.push(style, shade);
    return this.verts++;
  }

  add(b: BuildingInput): boolean {
    // Walls need outer rings clockwise in (x, z) and holes anticlockwise so faces point outward.
    const outer = signedArea(b.outer) > 0 ? [...b.outer].reverse() : b.outer;
    const holes = b.holes.map((h) => (signedArea(h) < 0 ? [...h].reverse() : h));
    let tris: number[][];
    try {
      tris = ShapeUtils.triangulateShape(
        outer.map((p) => new Vector2(p[0], p[1])),
        holes.map((h) => h.map((p) => new Vector2(p[0], p[1]))),
      );
    } catch {
      return false;
    }
    if (tris.length === 0) return false;
    this.triStart.push(this.idx.count / 3);
    const rings = [outer, ...holes];
    const topIndex: number[] = [];
    for (const ring of rings) {
      const n = ring.length;
      const bottoms: number[] = [];
      const tops: number[] = [];
      for (const p of ring) {
        bottoms.push(this.vert(p[0], b.base, p[1], b.style, b.shade));
        tops.push(this.vert(p[0], b.top, p[1], b.style, b.shade));
      }
      topIndex.push(...tops);
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        this.idx.push(bottoms[i], bottoms[j], tops[j], bottoms[i], tops[j], tops[i]);
      }
    }
    const all = rings.flat();
    for (const [a, c, d] of tris) {
      const pa = all[a];
      const pc = all[c];
      const pd = all[d];
      // Roof faces must point up: clockwise in (x, z).
      const cross = (pc[0] - pa[0]) * (pd[1] - pa[1]) - (pc[1] - pa[1]) * (pd[0] - pa[0]);
      if (cross < 0) this.idx.push(topIndex[a], topIndex[c], topIndex[d]);
      else this.idx.push(topIndex[a], topIndex[d], topIndex[c]);
    }
    return true;
  }
}

export interface RibbonOptions {
  width: number;
  /** Height (world units) at a point, given distance along the line and its total length. */
  y: (x: number, z: number, s: number, length: number) => number;
  /** Extra per-vertex byte (road class, track kind…). */
  tag: number;
  /** Subdivide segments longer than this so heights follow terrain and ramps. */
  maxSegment?: number;
}

/** Flat ribbons along polylines with (u along, v across, remaining length) coordinates for markings. */
export class RibbonMesh {
  pos = new Buf(Float32Array);
  uv = new Buf(Float32Array);
  tag = new Buf(Uint8Array);
  idx = new Buf(Uint32Array);
  verts = 0;

  add(input: readonly V2[], o: RibbonOptions) {
    const pts: V2[] = [];
    const max = o.maxSegment ?? 6;
    for (let i = 0; i < input.length; i++) {
      if (i > 0) {
        const a = input[i - 1];
        const b = input[i];
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const n = Math.ceil(len / max);
        for (let k = 1; k < n; k++) pts.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
      }
      const p = input[i];
      if (pts.length === 0 || Math.hypot(p[0] - pts[pts.length - 1][0], p[1] - pts[pts.length - 1][1]) > 1e-3) pts.push(p);
    }
    if (pts.length < 2) return;
    const s: number[] = [0];
    for (let i = 1; i < pts.length; i++) s.push(s[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const total = s[s.length - 1];
    const h = o.width / 2;
    const first = this.verts;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[Math.max(0, i - 1)];
      const b = pts[Math.min(pts.length - 1, i + 1)];
      const c = pts[i];
      // Average of adjacent segment normals, lengthened for the miter (capped).
      const n1 = i > 0 ? norm(a, c) : norm(c, b);
      const n2 = i < pts.length - 1 ? norm(c, b) : n1;
      let nx = n1[0] + n2[0];
      let nz = n1[1] + n2[1];
      const l = Math.hypot(nx, nz) || 1;
      nx /= l;
      nz /= l;
      const miter = Math.min(2.2, 1 / Math.max(0.35, nx * n2[0] + nz * n2[1]));
      const y = o.y(c[0], c[1], s[i], total);
      this.pos.push(c[0] + nx * h * miter, y, c[1] + nz * h * miter, c[0] - nx * h * miter, y, c[1] - nz * h * miter);
      this.uv.push(s[i], 1, total - s[i], s[i], -1, total - s[i]);
      this.tag.push(o.tag, o.tag);
      this.verts += 2;
    }
    for (let i = 0; i < pts.length - 1; i++) {
      const v = first + i * 2;
      // Upward-facing triangles.
      this.idx.push(v, v + 2, v + 1, v + 1, v + 2, v + 3);
    }
  }
}

function norm(a: V2, b: V2): V2 {
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const l = Math.hypot(dx, dz) || 1;
  return [-dz / l, dx / l];
}
