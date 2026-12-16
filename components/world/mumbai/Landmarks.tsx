"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { mumbaiToWorld } from "@/lib/cities/mumbai-bounds";
import type { LandmarkGeo, MumbaiAssets, V2 } from "./assets";
import { pickables } from "./camera-state";
import { groundY } from "./geo";
import { shared } from "./shaders";

/**
 * Procedural low-poly models of the landmarks, placed at their OSM positions
 * (landmarks.json). Sizes follow the real structures; shapes are simplified.
 */

const lit = new Set<THREE.MeshLambertMaterial>();
function mat(color: string, glow = false) {
  const m = new THREE.MeshLambertMaterial({ color, flatShading: true });
  if (glow) {
    m.emissive = new THREE.Color(color);
    m.emissiveIntensity = 0;
    lit.add(m);
  }
  return m;
}

const M = {
  basalt: mat("#d6b98c", true),
  basaltDark: mat("#b89a6e", true),
  taj: mat("#ece0c8", true),
  tajDome: mat("#b4553c", true),
  csmt: mat("#cfae84", true),
  csmtDome: mat("#9a8e74", true),
  white: mat("#f2efe8", true),
  concrete: mat("#e4e0d8"),
  steel: mat("#c9ccd0"),
  track: mat("#b8946a"),
  rail: mat("#f4f1ea"),
  grass: mat("#8fb86a"),
  stand: mat("#dcd6cb"),
  tank: mat("#e9e7e1"),
  tankRoof: mat("#c9c5bc"),
  fort: mat("#a99a82"),
  glass: mat("#7fa3b6"),
};

function Box({ p, s, m, r = 0 }: { p: [number, number, number]; s: [number, number, number]; m: THREE.Material; r?: number }) {
  return (
    <mesh position={p} rotation-y={r} material={m} castShadow receiveShadow>
      <boxGeometry args={s} />
    </mesh>
  );
}

function Dome({ p, r, m }: { p: [number, number, number]; r: number; m: THREE.Material }) {
  return (
    <mesh position={p} material={m} castShadow>
      <sphereGeometry args={[r, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2]} />
    </mesh>
  );
}

function Cyl({ p, r, h, m, seg = 10 }: { p: [number, number, number]; r: number; h: number; m: THREE.Material; seg?: number }) {
  return (
    <mesh position={[p[0], p[1] + h / 2, p[2]]} material={m} castShadow receiveShadow>
      <cylinderGeometry args={[r, r, h, seg]} />
    </mesh>
  );
}

/** Gateway of India: 26 m basalt arch with four turrets, facing the harbour (east). */
function Gateway() {
  return (
    <group rotation-y={Math.PI / 2}>
      <Box p={[0, 0.2, 0]} s={[3.4, 0.4, 2.2]} m={M.basaltDark} />
      <Box p={[-1.05, 1.4, 0]} s={[1.0, 2.0, 1.6]} m={M.basalt} />
      <Box p={[1.05, 1.4, 0]} s={[1.0, 2.0, 1.6]} m={M.basalt} />
      <Box p={[0, 2.25, 0]} s={[3.1, 0.6, 1.6]} m={M.basalt} />
      {[-1.4, 1.4].flatMap((x) => [-0.7, 0.7].map((z) => <Cyl key={`${x}${z}`} p={[x, 2.4, z]} r={0.18} h={0.4} m={M.basaltDark} />))}
      {[-1.4, 1.4].flatMap((x) => [-0.7, 0.7].map((z) => <Dome key={`d${x}${z}`} p={[x, 2.8, z]} r={0.2} m={M.basalt} />))}
      <Dome p={[0, 2.55, 0]} r={0.45} m={M.basalt} />
    </group>
  );
}

/** Taj Mahal Palace: long six-storey façade with the red central dome. */
function Taj() {
  return (
    <group rotation-y={Math.PI / 2}>
      <Box p={[0, 1.6, 0]} s={[8.5, 3.2, 2.2]} m={M.taj} />
      <Box p={[0, 1.9, 0]} s={[2.4, 3.8, 2.6]} m={M.taj} />
      <mesh position={[0, 3.8, 0]} material={M.tajDome} castShadow>
        <sphereGeometry args={[1.05, 12, 8, 0, Math.PI * 2, 0, Math.PI / 1.8]} />
      </mesh>
      {[-3.9, 3.9].map((x) => (
        <group key={x}>
          <Box p={[x, 1.9, 0]} s={[1.0, 3.8, 2.4]} m={M.taj} />
          <Dome p={[x, 3.8, 0]} r={0.5} m={M.tajDome} />
        </group>
      ))}
      <Box p={[0, 0.4, 3.2]} s={[10, 0.8, 4]} m={M.glass} />
    </group>
  );
}

/** CSMT: Victorian Gothic terminus with its central dome tower and wings. */
function Csmt() {
  return (
    <group rotation-y={-0.35}>
      <Box p={[0, 1.4, 0]} s={[3.2, 2.8, 3.2]} m={M.csmt} />
      <Cyl p={[0, 2.8, 0]} r={1.1} h={1.4} m={M.csmt} seg={8} />
      <mesh position={[0, 4.2, 0]} material={M.csmtDome} castShadow>
        <sphereGeometry args={[1.05, 8, 6, 0, Math.PI * 2, 0, Math.PI / 2]} />
      </mesh>
      <Cyl p={[0, 5.1, 0]} r={0.08} h={0.8} m={M.csmtDome} />
      {[-1, 1].map((sgn) => (
        <group key={sgn}>
          <Box p={[sgn * 4.2, 1.1, -0.6]} s={[5.4, 2.2, 1.8]} m={M.csmt} />
          <Box p={[sgn * 6.6, 1.0, 1.4]} s={[1.6, 2.0, 5.0]} m={M.csmt} />
          {[0, 1, 2].map((k) => (
            <mesh key={k} position={[sgn * (2.4 + k * 1.6), 2.5, -0.6]} material={M.csmtDome} castShadow>
              <coneGeometry args={[0.3, 0.7, 4]} />
            </mesh>
          ))}
        </group>
      ))}
    </group>
  );
}

/** Haji Ali Dargah on its islet, with the tidal causeway toward the shore. */
function HajiAli({ shoreDir }: { shoreDir: V2 }) {
  const len = 42;
  const ang = Math.atan2(shoreDir[0], shoreDir[1]);
  return (
    <group>
      <Cyl p={[0, -0.3, 0]} r={2.4} h={0.55} m={M.concrete} seg={14} />
      <Box p={[0, 0.7, 0]} s={[2.4, 1.2, 2.4]} m={M.white} />
      <Dome p={[0, 1.3, 0]} r={0.9} m={M.white} />
      <Cyl p={[1.5, 0.2, 1.1]} r={0.16} h={3.2} m={M.white} seg={8} />
      <mesh position={[1.5, 3.5, 1.1]} material={M.white}>
        <coneGeometry args={[0.2, 0.5, 8]} />
      </mesh>
      <group rotation-y={ang}>
        <Box p={[0, 0.05, len / 2 + 2]} s={[0.6, 0.18, len]} m={M.concrete} />
      </group>
    </group>
  );
}

/** Mahalaxmi Racecourse: the oval track and the grandstand. */
function Racecourse() {
  const ring = useMemo(() => {
    const g = new THREE.RingGeometry(1, 1.06, 64);
    g.rotateX(-Math.PI / 2);
    return g;
  }, []);
  return (
    <group rotation-y={0.35}>
      <mesh geometry={ring} scale={[44, 1, 30]} position={[0, 0.06, 0]} material={M.track} receiveShadow />
      <mesh geometry={ring} scale={[47, 1, 32.6]} position={[0, 0.07, 0]} material={M.rail} />
      <Box p={[0, 0.9, 34]} s={[16, 1.8, 2.4]} m={M.stand} />
    </group>
  );
}

/** Wankhede Stadium: bowl, pitch and four floodlight towers. */
function Wankhede() {
  const bowl = useMemo(() => {
    const pts = [new THREE.Vector2(6.6, 0), new THREE.Vector2(9.4, 0), new THREE.Vector2(9.6, 2.4), new THREE.Vector2(9.0, 2.6), new THREE.Vector2(6.6, 0.4)];
    return new THREE.LatheGeometry(pts, 24);
  }, []);
  return (
    <group>
      <mesh geometry={bowl} material={M.stand} castShadow receiveShadow />
      <Cyl p={[0, 0, 0]} r={6.7} h={0.08} m={M.grass} seg={24} />
      <Box p={[0, 0.1, 0]} s={[0.3, 0.04, 2]} m={M.track} />
      {[0, 1, 2, 3].map((k) => {
        const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
        return (
          <group key={k} position={[Math.cos(a) * 10.2, 0, Math.sin(a) * 10.2]}>
            <Cyl p={[0, 0, 0]} r={0.12} h={6.5} m={M.steel} seg={6} />
            <Box p={[0, 6.6, 0]} s={[1.4, 0.8, 0.2]} r={-a} m={M.white} />
          </group>
        );
      })}
    </group>
  );
}

/** Airport: control tower beside Terminal 2. */
function AirportTower() {
  return (
    <group position={[-22, 0, 14]}>
      <Cyl p={[0, 0, 0]} r={0.7} h={8.5} m={M.concrete} seg={10} />
      <mesh position={[0, 9.1, 0]} material={M.glass} castShadow>
        <cylinderGeometry args={[1.5, 1.1, 1.2, 10]} />
      </mesh>
      <Cyl p={[0, 9.7, 0]} r={1.6} h={0.25} m={M.white} />
    </group>
  );
}

/** Bandra Fort: low stone walls on the headland. */
function BandraFort() {
  return (
    <group>
      <Box p={[0, 0.5, 0]} s={[5, 1.0, 0.6]} m={M.fort} />
      <Box p={[0, 0.5, 3]} s={[5, 1.0, 0.6]} m={M.fort} />
      <Box p={[-2.3, 0.5, 1.5]} s={[0.6, 1.0, 3.6]} m={M.fort} />
      <Box p={[2.3, 0.6, 1.5]} s={[0.6, 1.2, 3.6]} m={M.fort} />
    </group>
  );
}

/**
 * Storage tanks at the Mahul / Trombay refineries. Representative only: the
 * number and placement are illustrative, not surveyed, and no emissions are
 * attached to them.
 */
function RefineryTanks() {
  const tanks = useMemo(() => {
    const out: { x: number; z: number; r: number }[] = [];
    let k = 0;
    for (let i = 0; i < 4; i++)
      for (let j = 0; j < 5; j++) {
        k++;
        out.push({ x: i * 7 + ((k * 37) % 3), z: j * 7 + ((k * 17) % 3), r: 2 + ((k * 13) % 3) * 0.6 });
      }
    return out;
  }, []);
  return (
    <group>
      {tanks.map((t, i) => (
        <group key={i} position={[t.x, 0, t.z]}>
          <Cyl p={[0, 0, 0]} r={t.r} h={1.6} m={M.tank} seg={16} />
          <Cyl p={[0, 1.6, 0]} r={t.r * 0.98} h={0.08} m={M.tankRoof} seg={16} />
        </group>
      ))}
    </group>
  );
}

/** Bandra–Worli Sea Link: cable-stayed pylons with fanned cables over the deck from OSM. */
function SeaLinkPylons({ assets }: { assets: MumbaiAssets }) {
  const geo = useMemo(() => {
    const lines = assets.landmarks.seaLink.map((flat) => {
      const pts: V2[] = [];
      for (let i = 0; i < flat.length; i += 2) pts.push([flat[i], flat[i + 1]]);
      return pts;
    });
    const main = lines.sort((a, b) => b.length - a.length)[0];
    if (!main || main.length < 2) return null;
    const near = (target: V2) => {
      let best = { d: Infinity, p: main[0], dir: [0, 1] as V2 };
      for (let i = 1; i < main.length; i++) {
        const a = main[i - 1];
        const b = main[i];
        const dx = b[0] - a[0];
        const dz = b[1] - a[1];
        const l2 = dx * dx + dz * dz || 1;
        const t = Math.max(0, Math.min(1, ((target[0] - a[0]) * dx + (target[1] - a[1]) * dz) / l2));
        const p: V2 = [a[0] + dx * t, a[1] + dz * t];
        const d = Math.hypot(p[0] - target[0], p[1] - target[1]);
        const l = Math.sqrt(l2);
        if (d < best.d) best = { d, p, dir: [dx / l, dz / l] };
      }
      return best;
    };
    return [
      { ...near(mumbaiToWorld(19.0379, 72.8174)), height: 12.8, span: 25 },
      { ...near(mumbaiToWorld(19.0245, 72.8159)), height: 5.5, span: 10 },
    ];
  }, [assets]);
  const cables = useMemo(() => {
    if (!geo) return null;
    const pos: number[] = [];
    const deckY = 2.2;
    for (const p of geo) {
      const nx = -p.dir[1];
      const nz = p.dir[0];
      for (const side of [-1, 1])
        for (let k = 1; k <= 9; k++)
          for (const along of [-1, 1]) {
            const d = (k / 9) * p.span * along;
            pos.push(p.p[0] + nx * 0.25 * side, p.height + 0.4 - k * 0.06, p.p[1] + nz * 0.25 * side);
            pos.push(p.p[0] + p.dir[0] * d + nx * 1.0 * side, deckY, p.p[1] + p.dir[1] * d + nz * 1.0 * side);
          }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    return g;
  }, [geo]);
  if (!geo) return null;
  return (
    <group>
      {geo.map((p, i) => {
        const ang = Math.atan2(p.dir[0], p.dir[1]);
        return (
          <group key={i} position={[p.p[0], 0, p.p[1]]} rotation-y={ang}>
            {/* Inverted-Y pylon: two legs meeting above the deck. */}
            <mesh position={[-0.9, p.height * 0.32, 0]} rotation-z={-0.09} material={M.concrete} castShadow>
              <boxGeometry args={[0.4, p.height * 0.66, 0.5]} />
            </mesh>
            <mesh position={[0.9, p.height * 0.32, 0]} rotation-z={0.09} material={M.concrete} castShadow>
              <boxGeometry args={[0.4, p.height * 0.66, 0.5]} />
            </mesh>
            <mesh position={[0, p.height * 0.82, 0]} material={M.concrete} castShadow>
              <boxGeometry args={[0.5, p.height * 0.38, 0.55]} />
            </mesh>
          </group>
        );
      })}
      {cables && (
        <lineSegments geometry={cables}>
          <lineBasicMaterial color="#f4f2ec" transparent opacity={0.85} />
        </lineSegments>
      )}
    </group>
  );
}

function modelFor(l: LandmarkGeo, assets: MumbaiAssets) {
  switch (l.id) {
    case "gateway":
      return <Gateway />;
    case "taj":
      return <Taj />;
    case "csmt":
      return <Csmt />;
    case "haji-ali": {
      const shore = mumbaiToWorld(18.9795, 72.8128);
      const d = Math.hypot(shore[0] - l.at[0], shore[1] - l.at[1]) || 1;
      return <HajiAli shoreDir={[(shore[0] - l.at[0]) / d, (shore[1] - l.at[1]) / d]} />;
    }
    case "racecourse":
      return <Racecourse />;
    case "wankhede":
      return <Wankhede />;
    case "airport":
      return <AirportTower />;
    case "bandra-fort":
      return <BandraFort />;
    default:
      void assets;
      return null;
  }
}

export function Landmarks({ assets }: { assets: MumbaiAssets }) {
  const groups = useRef<(THREE.Group | null)[]>([]);
  const items = assets.landmarks.landmarks;
  const tanksAt = useMemo(() => {
    const p = mumbaiToWorld(19.0005, 72.8895);
    return [p[0], groundY(assets.terrain, p[0], p[1]), p[1]] as [number, number, number];
  }, [assets]);

  useEffect(() => {
    const gs = groups.current.filter((g): g is THREE.Group => g !== null);
    for (const g of gs) pickables.add(g);
    return () => {
      for (const g of gs) pickables.delete(g);
    };
  }, [items]);

  useFrame(() => {
    const n = shared.uNight.value;
    for (const m of lit) m.emissiveIntensity = n * 0.55;
  });

  return (
    <group>
      {items.map((l, i) => {
        const model = modelFor(l, assets);
        if (!model) return null;
        // Haji Ali stands in the sea: keep it at water level.
        const y = l.id === "haji-ali" ? 0.2 : groundY(assets.terrain, l.at[0], l.at[1]);
        return (
          <group key={l.id} ref={(g) => void (groups.current[i] = g)} position={[l.at[0], y, l.at[1]]} userData={{ landmark: l.id }}>
            {model}
          </group>
        );
      })}
      <SeaLinkPylons assets={assets} />
      <group position={tanksAt}>
        <RefineryTanks />
      </group>
    </group>
  );
}
