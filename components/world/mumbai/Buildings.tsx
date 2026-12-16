"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { useMumbaiStore } from "@/store/mumbai-store";
import { getBin, type GeoBin, type MumbaiAssets } from "./assets";
import { cameraState, pickables } from "./camera-state";
import { makeBuildingMaterial, makeRoadMaterial } from "./shaders";

/** Camera distance below which full-detail tiles stream in. */
export const NEAR_DISTANCE = 1000;
const MAX_TILES = 24;
const CACHE_TILES = 40;

const buildingMat = makeBuildingMaterial();
const farMat = makeBuildingMaterial({ far: true });
const minorRoadMat = makeRoadMaterial();
const highlightMat = new THREE.MeshBasicMaterial({ color: "#ffd166", transparent: true, opacity: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });

// ── Tree and rooftop-tank models (low-poly, vertex coloured) ─────────────────
function coloured(g: THREE.BufferGeometry, hex: string) {
  const out = g.index ? g.toNonIndexed() : g;
  out.deleteAttribute("uv");
  out.deleteAttribute("normal");
  const c = new THREE.Color(hex);
  const n = out.attributes.position.count;
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
  out.setAttribute("color", new THREE.BufferAttribute(col, 3));
  return out;
}

function treeModels(): THREE.BufferGeometry[] {
  const trunk = (h: number, r: number) => coloured(new THREE.CylinderGeometry(r * 0.7, r, h, 5).translate(0, h / 2, 0), "#8a6a4c");
  const broadleaf = mergeGeometries([trunk(0.3, 0.04), coloured(new THREE.IcosahedronGeometry(0.34, 0).scale(1, 0.85, 1).translate(0, 0.52, 0), "#7fa35a")]);
  const fronds = new THREE.ConeGeometry(0.34, 0.16, 7).translate(0, 0.86, 0);
  const palm = mergeGeometries([trunk(0.82, 0.03), coloured(fronds, "#6f9c4c"), coloured(new THREE.IcosahedronGeometry(0.09, 0).translate(0, 0.8, 0), "#7a6a3a")]);
  const mangrove = coloured(new THREE.IcosahedronGeometry(0.42, 0).scale(1.2, 0.55, 1.2).translate(0, 0.2, 0), "#5c7f52");
  const canopy = mergeGeometries([
    coloured(new THREE.IcosahedronGeometry(0.5, 0).scale(1, 0.8, 1).translate(0, 0.45, 0), "#6c9450"),
    coloured(new THREE.IcosahedronGeometry(0.34, 0).translate(0.32, 0.38, 0.12), "#77a05a"),
  ]);
  return [broadleaf, palm, mangrove, canopy].map((g) => {
    g.computeVertexNormals();
    return g;
  });
}
const TREE_MODELS = treeModels();
const treeMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
const tankGeo = new THREE.CylinderGeometry(0.07, 0.07, 0.13, 7).translate(0, 0.065, 0);
const tankMat = new THREE.MeshLambertMaterial({ color: "#ffffff" });

/** Instanced trees: data = [x, y, z, kind*10 + scale*4] (Int16 relative to origin, or Float32 absolute). */
function buildTrees(data: ArrayLike<number>, origin: [number, number], q: number, far: boolean) {
  const byKind: number[][] = [[], [], [], []];
  for (let i = 0; i < data.length; i += 4) byKind[Math.min(3, Math.floor(data[i + 3] / 10))].push(i);
  const o = new THREE.Object3D();
  const tint = new THREE.Color();
  return byKind.flatMap((list, kind): THREE.InstancedMesh[] => {
      if (list.length === 0) return [];
      const mesh = new THREE.InstancedMesh(TREE_MODELS[kind], treeMat, list.length);
      list.forEach((i, k) => {
        const s = ((data[i + 3] % 10) / 4) * (far ? 2.6 : 1);
        o.position.set(origin[0] + data[i] * q, data[i + 1] * q, origin[1] + data[i + 2] * q);
        o.rotation.set(0, (i * 2.399) % (Math.PI * 2), 0);
        o.scale.setScalar(s);
        o.updateMatrix();
        mesh.setMatrixAt(k, o.matrix);
        const v = 0.88 + ((i * 7919) % 100) / 400;
        mesh.setColorAt(k, tint.setRGB(v, v * (0.96 + ((i * 31) % 10) / 120), v));
      });
      mesh.castShadow = !far;
      mesh.receiveShadow = false;
      mesh.computeBoundingSphere();
      return [mesh];
    });
}

// ── Tiles ────────────────────────────────────────────────────────────────────
interface TileData {
  id: string;
  origin: [number, number];
  buildings: THREE.Mesh | null;
  roads: THREE.Mesh | null;
  trees: THREE.InstancedMesh[];
  tanks: THREE.InstancedMesh | null;
  triStart: Uint32Array;
  info: Uint16Array;
  names: string[];
  types: string[];
  dispose(): void;
}

function buildTile(bin: GeoBin): TileData {
  const h = bin.header as { id: string; origin: [number, number]; names: string[]; types: string[] };
  const a = bin.arrays;
  const [ox, oz] = h.origin;
  let buildings: THREE.Mesh | null = null;
  if (a.bPos.length > 0) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(a.bPos, 3));
    g.setAttribute("aAttr", new THREE.BufferAttribute(a.bAttr, 2));
    g.setIndex(new THREE.BufferAttribute(a.bIdx, 1));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    buildings = new THREE.Mesh(g, buildingMat);
    buildings.position.set(ox, 0, oz);
    buildings.scale.set(0.02, 0.02, 0.02);
    buildings.castShadow = true;
    buildings.receiveShadow = true;
    buildings.userData = { tile: h.id };
  }
  let roads: THREE.Mesh | null = null;
  if (a.rPos.length > 0) {
    const g = new THREE.BufferGeometry();
    const n = a.rPos.length / 3;
    // Minor streets: x/z quantised at 0.05, y at 0.02.
    g.setAttribute("position", new THREE.BufferAttribute(a.rPos, 3));
    g.setAttribute("aRoad", new THREE.BufferAttribute(a.rUv, 3));
    g.setAttribute("aTag", new THREE.BufferAttribute(new Uint8Array(n).fill(6), 1));
    g.setIndex(new THREE.BufferAttribute(a.rIdx, 1));
    g.computeBoundingSphere();
    roads = new THREE.Mesh(g, minorRoadMat);
    roads.position.set(ox, 0.01, oz);
    roads.scale.set(0.05, 0.02, 0.05);
    roads.receiveShadow = true;
  }
  const trees = buildTrees(a.trees, [ox, oz], 0.02, false);
  let tanks: THREE.InstancedMesh | null = null;
  if (a.props.length > 0) {
    const n = a.props.length / 4;
    tanks = new THREE.InstancedMesh(tankGeo, tankMat, n);
    const o = new THREE.Object3D();
    const black = new THREE.Color("#2b2b2e");
    const blue = new THREE.Color("#3d6fa8");
    for (let i = 0; i < n; i++) {
      o.position.set(ox + a.props[i * 4] * 0.02, a.props[i * 4 + 1] * 0.02, oz + a.props[i * 4 + 2] * 0.02);
      o.updateMatrix();
      tanks.setMatrixAt(i, o.matrix);
      tanks.setColorAt(i, a.props[i * 4 + 3] === 1 ? blue : black);
    }
    tanks.castShadow = true;
    tanks.computeBoundingSphere();
  }
  return {
    id: h.id,
    origin: [ox, oz],
    buildings,
    roads,
    trees,
    tanks,
    triStart: a.bTri as Uint32Array,
    info: a.bInfo as Uint16Array,
    names: h.names,
    types: h.types,
    dispose() {
      buildings?.geometry.dispose();
      roads?.geometry.dispose();
      for (const t of trees) t.dispose();
      tanks?.dispose();
    },
  };
}

/** Index of the building that owns triangle `tri` (binary search over first triangles). */
export function buildingOfTriangle(triStart: Uint32Array, tri: number): number {
  let lo = 0;
  let hi = triStart.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (triStart[mid] <= tri) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

export const tileRegistry = new Map<string, TileData>();

function TileView({ tile, showTrees, showBuildings }: { tile: TileData; showTrees: boolean; showBuildings: boolean }) {
  useEffect(() => {
    const b = tile.buildings;
    if (!b || !showBuildings) return;
    pickables.add(b);
    return () => void pickables.delete(b);
  }, [tile, showBuildings]);
  return (
    <group>
      {tile.buildings && showBuildings && <primitive object={tile.buildings} />}
      {tile.roads && <primitive object={tile.roads} />}
      {tile.tanks && showBuildings && <primitive object={tile.tanks} />}
      {showTrees && tile.trees.map((t, i) => <primitive key={i} object={t} />)}
    </group>
  );
}

function FarBuildings({ assets, nearIds, show }: { assets: MumbaiAssets; nearIds: Set<string>; show: boolean }) {
  const meshes = useMemo(() => {
    const h = assets.buildingsFar.header as { ranges: { id: string; vertexStart: number; vertexCount: number; indexStart: number; indexCount: number }[] };
    const pos = assets.buildingsFar.arrays.pos as Int16Array;
    const attr = assets.buildingsFar.arrays.attr as Uint8Array;
    const idx = assets.buildingsFar.arrays.idx as Uint32Array;
    return h.ranges.map((r) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(pos.subarray(r.vertexStart * 3, (r.vertexStart + r.vertexCount) * 3), 3));
      g.setAttribute("aAttr", new THREE.BufferAttribute(attr.subarray(r.vertexStart * 2, (r.vertexStart + r.vertexCount) * 2), 2));
      g.setIndex(new THREE.BufferAttribute(idx.subarray(r.indexStart, r.indexStart + r.indexCount), 1));
      g.computeBoundingSphere();
      const m = new THREE.Mesh(g, farMat);
      m.scale.set(0.1, 0.02, 0.1);
      m.castShadow = true;
      m.receiveShadow = true;
      return { id: r.id, mesh: m };
    });
  }, [assets]);
  if (!show) return null;
  return (
    <group>
      {meshes.map(({ id, mesh }) => (nearIds.has(id) ? null : <primitive key={id} object={mesh} />))}
    </group>
  );
}

function FarTrees({ assets, visible }: { assets: MumbaiAssets; visible: boolean }) {
  const meshes = useMemo(() => buildTrees(assets.treesFar.arrays.trees as Float32Array, [0, 0], 1, true), [assets]);
  return <group visible={visible}>{meshes.map((m, i) => <primitive key={i} object={m} />)}</group>;
}

/** Highlights the selected building by re-drawing its triangles over the tile mesh. */
function BuildingHighlight() {
  const sel = useMumbaiStore((s) => s.selection);
  const mesh = useMemo(() => {
    if (!sel || sel.kind !== "building") return null;
    const tile = tileRegistry.get(sel.tile);
    if (!tile?.buildings) return null;
    const g = tile.buildings.geometry;
    const start = tile.triStart[sel.index] * 3;
    const end = (sel.index + 1 < tile.triStart.length ? tile.triStart[sel.index + 1] : g.index!.count / 3) * 3;
    const hg = new THREE.BufferGeometry();
    hg.setAttribute("position", g.attributes.position);
    hg.setIndex(new THREE.BufferAttribute((g.index!.array as Uint32Array).slice(start, end), 1));
    const m = new THREE.Mesh(hg, highlightMat);
    m.position.copy(tile.buildings.position);
    m.scale.copy(tile.buildings.scale);
    m.renderOrder = 4;
    return m;
  }, [sel]);
  useEffect(() => () => mesh?.geometry.dispose(), [mesh]);
  return mesh ? <primitive object={mesh} /> : null;
}

export function Buildings({ assets }: { assets: MumbaiAssets }) {
  const layers = useMumbaiStore((s) => s.layers);
  const [loaded, setLoaded] = useState<TileData[]>([]);
  const cache = useRef(new Map<string, { tile: TileData; used: number }>());
  const inflight = useRef(new Set<string>());
  const wanted = useRef<string[]>([]);
  const lastCheck = useRef(0);
  const [farTreesVisible, setFarTreesVisible] = useState(true);
  const index = assets.meta.tile.index;

  // Release GPU memory on unmount.
  useLayoutEffect(() => {
    const c = cache.current;
    return () => {
      for (const { tile } of c.values()) tile.dispose();
      c.clear();
      tileRegistry.clear();
    };
  }, []);

  useFrame(({ clock }) => {
    const now = clock.elapsedTime;
    if (now - lastCheck.current < 0.3) return;
    lastCheck.current = now;
    const d = cameraState.distance;
    const t = cameraState.target;
    const farVis = d > 650;
    if (farVis !== farTreesVisible) setFarTreesVisible(farVis);
    let want: string[] = [];
    if (d < NEAR_DISTANCE) {
      const radius = Math.min(1300, Math.max(420, d * 1.5));
      want = index
        .map((e) => ({ id: e.id, d: Math.hypot(e.centre[0] - t.x, e.centre[1] - t.z) }))
        .filter((e) => e.d < radius)
        .sort((a, b) => a.d - b.d)
        .slice(0, MAX_TILES)
        .map((e) => e.id);
    }
    wanted.current = want;
    // Fetch missing tiles, nearest first, two at a time.
    for (const id of want) {
      if (cache.current.has(id) || inflight.current.has(id) || inflight.current.size >= 2) continue;
      inflight.current.add(id);
      getBin(`tiles/${id}.bin`)
        .then((bin) => {
          const tile = buildTile(bin);
          cache.current.set(id, { tile, used: performance.now() });
          tileRegistry.set(id, tile);
        })
        .catch(() => undefined)
        .finally(() => {
          inflight.current.delete(id);
          lastCheck.current = 0;
        });
    }
    // Evict least recently wanted tiles beyond the cache budget.
    for (const id of want) {
      const e = cache.current.get(id);
      if (e) e.used = performance.now();
    }
    if (cache.current.size > CACHE_TILES) {
      const victims = [...cache.current.entries()].filter(([id]) => !want.includes(id)).sort((a, b) => a[1].used - b[1].used);
      for (const [id, e] of victims.slice(0, cache.current.size - CACHE_TILES)) {
        e.tile.dispose();
        cache.current.delete(id);
        tileRegistry.delete(id);
      }
    }
    const visible = want.flatMap((id) => {
      const e = cache.current.get(id);
      return e ? [e.tile] : [];
    });
    if (visible.length !== loaded.length || visible.some((tile, i) => tile !== loaded[i])) setLoaded(visible);
  });

  const nearIds = useMemo(() => new Set(loaded.map((t) => t.id)), [loaded]);
  return (
    <group>
      <FarBuildings assets={assets} nearIds={nearIds} show={layers.buildings} />
      {layers.green && <FarTrees assets={assets} visible={farTreesVisible} />}
      {loaded.map((tile) => (
        <TileView key={tile.id} tile={tile} showTrees={layers.green} showBuildings={layers.buildings} />
      ))}
      <BuildingHighlight />
    </group>
  );
}
