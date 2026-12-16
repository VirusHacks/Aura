"use client";

import { useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { MumbaiAssets } from "./assets";
import { makeGroundMaterial, makeWaterMaterial, shared } from "./shaders";

/** Terrain surface (land only: the sea is cut away by the shore field in the shader). */
function terrainGeometry(a: MumbaiAssets) {
  const t = a.terrain;
  const pos = new Float32Array(t.cols * t.rows * 3);
  const uv = new Float32Array(t.cols * t.rows * 2);
  const g = a.meta.ground;
  const gw = g.width * g.cell;
  const gh = g.height * g.cell;
  for (let r = 0; r < t.rows; r++) {
    for (let c = 0; c < t.cols; c++) {
      const i = r * t.cols + c;
      const x = t.x0 + c * t.cell;
      const z = t.z0 + r * t.cell;
      const y = Math.max(0.1, (t.heights[i] / 10 / 10) * 1.5);
      pos[i * 3] = x;
      pos[i * 3 + 1] = y;
      pos[i * 3 + 2] = z;
      uv[i * 2] = (x - a.meta.world.minX) / gw;
      uv[i * 2 + 1] = 1 - (z - a.meta.world.minZ) / gh;
    }
  }
  const idx = new Uint32Array((t.cols - 1) * (t.rows - 1) * 6);
  let k = 0;
  for (let r = 0; r < t.rows - 1; r++) {
    for (let c = 0; c < t.cols - 1; c++) {
      const i = r * t.cols + c;
      idx[k++] = i;
      idx[k++] = i + t.cols;
      idx[k++] = i + 1;
      idx[k++] = i + 1;
      idx[k++] = i + t.cols;
      idx[k++] = i + t.cols + 1;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * The diorama base: a slab under the sea, plus walls along the frame edges
 * from the terrain surface down, so the map reads as a model city on a table.
 */
function baseGeometry(a: MumbaiAssets, depth: number) {
  const t = a.terrain;
  const w = a.meta.world;
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const top = new THREE.Color("#5c9aa6").convertSRGBToLinear();
  const earth = new THREE.Color("#d8c7aa").convertSRGBToLinear();
  const bottom = new THREE.Color("#a88f70").convertSRGBToLinear();
  const h = (c: number, r: number) => Math.max(0.1, (t.heights[Math.min(t.rows - 1, r) * t.cols + Math.min(t.cols - 1, c)] / 100) * 1.5);
  const edge = (pts: [number, number, number][]) => {
    // pts: x, z, surface y along an edge; outward faces are set by order.
    for (let i = 0; i < pts.length - 1; i++) {
      const [x0, z0, y0] = pts[i];
      const [x1, z1, y1] = pts[i + 1];
      const v = pos.length / 3;
      // Four rows: surface, water line, earth, bottom.
      for (const [x, z, y] of [
        [x0, z0, y0],
        [x1, z1, y1],
      ]) {
        pos.push(x, y, z, x, -0.25, z, x, -1.2, z, x, -depth, z);
        col.push(earth.r, earth.g, earth.b, top.r, top.g, top.b, earth.r, earth.g, earth.b, bottom.r, bottom.g, bottom.b);
      }
      for (let k = 0; k < 3; k++) {
        const a0 = v + k;
        const b0 = v + 4 + k;
        idx.push(a0, a0 + 1, b0, b0, a0 + 1, b0 + 1);
      }
    }
  };
  const xs = (r: number, z: number, reverse: boolean) => {
    const out: [number, number, number][] = [];
    for (let c = 0; c < t.cols; c++) {
      const x = Math.min(w.maxX, t.x0 + c * t.cell);
      out.push([x, z, h(c, r)]);
    }
    return reverse ? out.reverse() : out;
  };
  const zs = (c: number, x: number, reverse: boolean) => {
    const out: [number, number, number][] = [];
    for (let r = 0; r < t.rows; r++) {
      const z = Math.min(w.maxZ, t.z0 + r * t.cell);
      out.push([x, z, h(c, r)]);
    }
    return reverse ? out.reverse() : out;
  };
  const lastR = Math.round((w.maxZ - t.z0) / t.cell);
  const lastC = Math.round((w.maxX - t.x0) / t.cell);
  edge(xs(0, w.minZ, true)); // north
  edge(xs(lastR, w.maxZ, false)); // south
  edge(zs(0, w.minX, false)); // west
  edge(zs(lastC, w.maxX, true)); // east
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

function binGeometry(pos: Float32Array, idx: Uint32Array) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

export function Land({ assets }: { assets: MumbaiAssets }) {
  const w = assets.meta.world;
  const terrain = useMemo(() => terrainGeometry(assets), [assets]);
  const ground = useMemo(() => makeGroundMaterial(assets), [assets]);
  const base = useMemo(() => baseGeometry(assets, 26), [assets]);
  const water = useMemo(() => {
    const m = makeWaterMaterial();
    m.uniforms.uShore.value = assets.shore;
    m.uniforms.uGround.value = shared.uGround.value;
    m.uniforms.uShoreScale.value = assets.meta.ground.shoreScale;
    return m;
  }, [assets]);
  const coast = useMemo(() => binGeometry(assets.coast.arrays.pos as Float32Array, assets.coast.arrays.idx as Uint32Array), [assets]);
  const lakes = useMemo(() => binGeometry(assets.lakes.arrays.pos as Float32Array, assets.lakes.arrays.idx as Uint32Array), [assets]);
  const lakeMat = useMemo(() => new THREE.MeshLambertMaterial({ color: "#7fb7c0", polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }), []);

  useFrame(() => {
    water.uniforms.uTime.value = shared.uTime.value;
    water.uniforms.uNight.value = shared.uNight.value;
    water.uniforms.uDusk.value = shared.uDusk.value;
    water.uniforms.uSunDir.value.copy(shared.uSunDir.value);
    water.uniforms.uSunColor.value.copy(shared.uSunColor.value);
    lakeMat.color.set(shared.uNight.value > 0.5 ? "#2c4656" : "#7fb7c0");
  });

  return (
    <group>
      <mesh geometry={terrain} material={ground} receiveShadow />
      <mesh position={[(w.minX + w.maxX) / 2, 0, (w.minZ + w.maxZ) / 2]} rotation-x={-Math.PI / 2} material={water} renderOrder={-1}>
        <planeGeometry args={[w.width, w.depth]} />
      </mesh>
      <mesh geometry={base}>
        <meshLambertMaterial vertexColors side={THREE.DoubleSide} />
      </mesh>
      {/* Underside, so the slab reads as solid from low angles. */}
      <mesh position={[(w.minX + w.maxX) / 2, -26, (w.minZ + w.maxZ) / 2]} rotation-x={Math.PI / 2}>
        <planeGeometry args={[w.width, w.depth]} />
        <meshLambertMaterial color="#a88f70" />
      </mesh>
      <mesh geometry={coast}>
        <meshLambertMaterial color="#cdbb9d" side={THREE.DoubleSide} />
      </mesh>
      <mesh geometry={lakes} material={lakeMat} receiveShadow />
    </group>
  );
}
