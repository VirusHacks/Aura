"use client";

import { useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { resolveMumbaiLighting, useMumbaiStore } from "@/store/mumbai-store";
import type { MumbaiAssets } from "./assets";
import { cameraState } from "./camera-state";
import { rand } from "./geo";
import { shared } from "./shaders";

interface LightPreset {
  sky: string;
  ground: string;
  hemi: number;
  sun: string;
  sunI: number;
  dir: [number, number, number];
  fog: string;
  night: number;
  dusk: number;
}

const PRESETS: Record<"day" | "sunset" | "night", LightPreset> = {
  day: { sky: "#f6f1e7", ground: "#b8a98d", hemi: 1.35, sun: "#fff1db", sunI: 2.3, dir: [0.42, 0.82, 0.38], fog: "#e7e2d6", night: 0, dusk: 0 },
  // Sun low over the Arabian Sea, to the west.
  sunset: { sky: "#ffd3ac", ground: "#86685a", hemi: 0.95, sun: "#ff9b5c", sunI: 2.2, dir: [-0.9, 0.2, 0.12], fog: "#efc4a2", night: 0.35, dusk: 1 },
  night: { sky: "#3b4c72", ground: "#191b24", hemi: 0.5, sun: "#9db3ff", sunI: 0.45, dir: [0.3, 0.75, -0.5], fog: "#1b2335", night: 1, dusk: 0 },
};

/** Sun, sky light, shadows and fog; the shadow frustum follows the camera target. */
export function Lighting({ hazeAqi }: { hazeAqi: number | null }) {
  const sun = useRef<THREE.DirectionalLight>(null);
  const hemi = useRef<THREE.HemisphereLight>(null);
  const { scene } = useThree();
  const fog = useMemo(() => new THREE.Fog("#e7e2d6", 2000, 9000), []);
  const tgt = useMemo(() => new THREE.Object3D(), []);
  const cur = useRef({ sky: new THREE.Color(), ground: new THREE.Color(), sun: new THREE.Color(), fog: new THREE.Color(), dir: new THREE.Vector3(0.4, 0.8, 0.4), hemi: 1.3, sunI: 2.3, night: 0, dusk: 0, init: false });
  const haze = new THREE.Color("#b9a789");

  useFrame((_, dt) => {
    const s = useMumbaiStore.getState();
    const p = PRESETS[resolveMumbaiLighting(s.lighting, s.clock || Date.now())];
    const c = cur.current;
    const k = c.init ? 1 - Math.exp(-dt * 2.5) : 1;
    c.init = true;
    c.sky.lerp(new THREE.Color(p.sky), k);
    c.ground.lerp(new THREE.Color(p.ground), k);
    c.sun.lerp(new THREE.Color(p.sun), k);
    // Polluted air: browner, closer haze (visual cue only; the numbers are in the panels).
    const hazeK = hazeAqi === null ? 0 : Math.min(1, Math.max(0, (hazeAqi - 80) / 260)) * (1 - p.night * 0.6);
    c.fog.lerp(new THREE.Color(p.fog).lerp(haze, hazeK * 0.45), k);
    c.dir.lerp(new THREE.Vector3(...p.dir).normalize(), k);
    c.hemi += (p.hemi - c.hemi) * k;
    c.sunI += (p.sunI - c.sunI) * k;
    c.night += (p.night - c.night) * k;
    c.dusk += (p.dusk - c.dusk) * k;

    shared.uNight.value = c.night;
    shared.uDusk.value = c.dusk;
    shared.uSunDir.value.copy(c.dir);
    shared.uSunColor.value.copy(c.sun);

    if (hemi.current) {
      hemi.current.color.copy(c.sky);
      hemi.current.groundColor.copy(c.ground);
      hemi.current.intensity = c.hemi;
    }
    const d = cameraState.distance;
    if (sun.current) {
      const t = cameraState.target;
      tgt.position.copy(t);
      tgt.updateMatrixWorld();
      sun.current.position.copy(t).addScaledVector(c.dir, 900);
      sun.current.color.copy(c.sun);
      sun.current.intensity = c.sunI;
      const cam = sun.current.shadow.camera;
      const ext = Math.min(520, Math.max(40, d * 0.55));
      if (cam.right !== ext) {
        cam.left = -ext;
        cam.right = ext;
        cam.top = ext;
        cam.bottom = -ext;
        cam.near = 100;
        cam.far = 2200;
        cam.updateProjectionMatrix();
      }
    }
    fog.color.copy(c.fog);
    const near = d * (1.15 - hazeK * 0.35);
    fog.near = near;
    fog.far = near + d * (3.2 - hazeK * 1.2) + 900;
    scene.fog = fog;
  });

  return (
    <>
      <hemisphereLight ref={hemi} />
      <directionalLight ref={sun} castShadow target={tgt} shadow-mapSize={[2048, 2048]} shadow-bias={-0.0004} shadow-normalBias={0.04} />
      <primitive object={tgt} />
    </>
  );
}

/** Wind: streaks drifting with the measured wind (Open-Meteo), around the camera target. */
export function Wind({ windFrom, speed }: { windFrom: number; speed: number }) {
  const N = 600;
  const geo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(N * 6), 3));
    return g;
  }, []);
  const seeds = useMemo(() => Array.from({ length: N }, (_, i) => [rand(i), rand(i + 0.5), rand(i + 0.25)]), []);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    const box = Math.min(1600, Math.max(120, cameraState.distance * 1.3));
    // Direction the air moves TO (from + 180°), compass → world (+x east, −z north).
    const to = ((windFrom + 180) * Math.PI) / 180;
    const vx = Math.sin(to);
    const vz = -Math.cos(to);
    const v = Math.max(0.6, speed) * box * 0.012;
    const len = Math.max(2, box * 0.025) * Math.min(2, 0.5 + speed / 4);
    const arr = geo.attributes.position.array as Float32Array;
    const c = cameraState.target;
    for (let i = 0; i < N; i++) {
      const [a, b, h] = seeds[i];
      let px = (a * box + vx * v * t) % box;
      let pz = (b * box + vz * v * t) % box;
      if (px < 0) px += box;
      if (pz < 0) pz += box;
      const x = c.x - box / 2 + px;
      const z = c.z - box / 2 + pz;
      const y = c.y + 8 + h * Math.min(80, box * 0.08);
      arr.set([x, y, z, x + vx * len, y, z + vz * len], i * 6);
    }
    geo.attributes.position.needsUpdate = true;
    geo.computeBoundingSphere();
  });
  return (
    <lineSegments geometry={geo} frustumCulled={false} renderOrder={6}>
      <lineBasicMaterial color="#ffffff" transparent opacity={0.55} depthWrite={false} />
    </lineSegments>
  );
}

/** Rain streaks near the camera when Open-Meteo reports precipitation. */
export function Rain({ intensity }: { intensity: number }) {
  const N = Math.round(400 + Math.min(1, intensity / 4) * 1600);
  const geo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(N * 6), 3));
    return g;
  }, [N]);
  const seeds = useMemo(() => Array.from({ length: N }, (_, i) => [rand(i * 1.7), rand(i * 2.3), rand(i * 3.1)]), [N]);
  useFrame(({ clock, camera }) => {
    const t = clock.elapsedTime;
    const box = Math.min(260, Math.max(40, cameraState.distance * 0.5));
    const arr = geo.attributes.position.array as Float32Array;
    const c = camera.position.clone().lerp(cameraState.target, 0.5);
    const fall = box * 0.9;
    for (let i = 0; i < N; i++) {
      const [a, b, h] = seeds[i];
      const x = c.x - box / 2 + a * box;
      const z = c.z - box / 2 + b * box;
      const y = c.y + fall / 2 - ((h * fall + t * fall * 0.9) % fall);
      arr.set([x, y, z, x + 0.15, y - box * 0.025, z], i * 6);
    }
    geo.attributes.position.needsUpdate = true;
  });
  return (
    <lineSegments geometry={geo} frustumCulled={false} renderOrder={7}>
      <lineBasicMaterial color="#cfe0ee" transparent opacity={0.45} depthWrite={false} />
    </lineSegments>
  );
}

/** Soft clay clouds drifting high over the city. */
export function Clouds({ assets, cover }: { assets: MumbaiAssets; cover: number }) {
  const w = assets.meta.world;
  const n = Math.round(4 + (cover / 100) * 18);
  const geo = useMemo(() => {
    const parts: THREE.BufferGeometry[] = [];
    for (let k = 0; k < 6; k++) parts.push(new THREE.IcosahedronGeometry(18 + rand(k) * 14, 1).translate((k - 2.5) * 20, rand(k + 9) * 8, rand(k + 3) * 18 - 9));
    // Icosahedrons are already non-indexed, so they merge as they are.
    const g = mergeGeometries(parts);
    g.scale(1, 0.55, 1);
    g.computeVertexNormals();
    return g;
  }, []);
  const mat = useMemo(() => new THREE.MeshLambertMaterial({ color: "#ffffff", transparent: true, opacity: 0.88, flatShading: true }), []);
  const ref = useRef<THREE.InstancedMesh>(null);
  const o = useMemo(() => new THREE.Object3D(), []);
  const tints = useMemo(() => ({ day: new THREE.Color("#ffffff"), dusk: new THREE.Color("#ffd8c0"), night: new THREE.Color("#8a96b4") }), []);
  useFrame(({ clock }) => {
    const m = ref.current;
    if (!m) return;
    const t = clock.elapsedTime;
    for (let i = 0; i < n; i++) {
      const x = w.minX + ((rand(i * 4.1) * w.width + t * 2.2) % w.width);
      const z = w.minZ + rand(i * 2.9) * w.depth;
      o.position.set(x, 170 + rand(i * 6.3) * 60, z);
      o.scale.setScalar(0.8 + rand(i * 1.9) * 0.9);
      o.rotation.y = rand(i) * 6;
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
    }
    m.count = n;
    m.instanceMatrix.needsUpdate = true;
    const night = shared.uNight.value;
    mat.color.copy(night > 0.5 ? tints.night : shared.uDusk.value > 0.5 ? tints.dusk : tints.day);
    // Clouds would hide the city from above: fade them when looking from very high,
    // and further at night, when unlit clouds read as dark stains on the map.
    mat.opacity = (cameraState.distance > 1400 ? 0.32 : 0.85) * (1 - night * 0.7);
  });
  return <instancedMesh ref={ref} args={[geo, mat, 24]} frustumCulled={false} />;
}
