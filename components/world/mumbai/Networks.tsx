"use client";

import { useLayoutEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { GeoBin, MumbaiAssets } from "./assets";
import { makeGlowMaterial, makeRailMaterial, makeRoadMaterial, shared } from "./shaders";

function ribbonGeometry(bin: GeoBin) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(bin.arrays.pos as Float32Array, 3));
  g.setAttribute("aRoad", new THREE.BufferAttribute(bin.arrays.uv as Float32Array, 3));
  g.setAttribute("aTag", new THREE.BufferAttribute(bin.arrays.tag as Uint8Array, 1));
  g.setIndex(new THREE.BufferAttribute(bin.arrays.idx as Uint32Array, 1));
  g.computeBoundingSphere();
  return g;
}

/** Bridge and viaduct piers: [x, z, top, bottom, width, angle] per pier. */
function Piers({ data, color, round }: { data: Float32Array; color: string; round?: boolean }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const count = data.length / 6;
  useLayoutEffect(() => {
    const m = ref.current;
    if (!m) return;
    const o = new THREE.Object3D();
    for (let i = 0; i < count; i++) {
      const [x, z, top, bottom, w, angle] = data.subarray(i * 6, i * 6 + 6);
      const h = Math.max(0.05, top - bottom);
      o.position.set(x, bottom + h / 2, z);
      o.rotation.set(0, angle, 0);
      if (round) o.scale.set(w, h, w);
      else o.scale.set(w * 1.7, h, 0.28);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
    }
    m.instanceMatrix.needsUpdate = true;
    m.computeBoundingSphere();
  }, [data, count, round]);
  if (count === 0) return null;
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, count]} castShadow receiveShadow frustumCulled={false}>
      {round ? <cylinderGeometry args={[0.5, 0.55, 1, 8]} /> : <boxGeometry />}
      <meshLambertMaterial color={color} />
    </instancedMesh>
  );
}

/** Points that glow at night: [x, y, z, kind] per light. */
function NightLights({ data, size, color }: { data: Float32Array; size: number; color: string }) {
  const geo = useMemo(() => {
    const n = data.length / 4;
    const pos = new Float32Array(n * 3);
    const kind = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = data[i * 4];
      pos[i * 3 + 1] = data[i * 4 + 1] + 0.35;
      pos[i * 3 + 2] = data[i * 4 + 2];
      kind[i] = data[i * 4 + 3];
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("aKind", new THREE.BufferAttribute(kind, 1));
    g.computeBoundingSphere();
    return g;
  }, [data]);
  const mat = useMemo(() => makeGlowMaterial(size, color), [size, color]);
  const ref = useRef<THREE.Points>(null);
  useFrame(({ size: s }) => {
    if (ref.current) ref.current.visible = shared.uNight.value > 0.05;
    mat.uniforms.uScale.value = s.height * 0.9;
  });
  return <points ref={ref} geometry={geo} material={mat} renderOrder={5} frustumCulled={false} />;
}

export function Networks({ assets }: { assets: MumbaiAssets }) {
  const roads = useMemo(() => ribbonGeometry(assets.roads), [assets]);
  const rail = useMemo(() => ribbonGeometry(assets.rail), [assets]);
  const roadMat = useMemo(() => makeRoadMaterial(), []);
  const railMat = useMemo(() => makeRailMaterial(), []);
  return (
    <group>
      <mesh geometry={roads} material={roadMat} receiveShadow />
      <Piers data={assets.roads.arrays.piers as Float32Array} color="#cfc8bb" />
      <mesh geometry={rail} material={railMat} receiveShadow />
      <Piers data={assets.rail.arrays.piers as Float32Array} color="#d6d0c4" round />
      <NightLights data={assets.roads.arrays.lights as Float32Array} size={0.9} color="#ffb45e" />
      <NightLights data={assets.roads.arrays.necklace as Float32Array} size={1.2} color="#ffe2a0" />
    </group>
  );
}
