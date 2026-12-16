"use client";

/**
 * City life: suburban trains, metro, traffic, ferries, ships and aircraft.
 * All movement is simulated from the real network geometry (tracks, roads,
 * runways, sea lanes); none of it is tracking data, and the UI says so.
 */
import { useLayoutEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { useMumbaiStore } from "@/store/mumbai-store";
import type { MumbaiAssets, TransitRoute } from "./assets";
import { cameraState } from "./camera-state";
import { Polyline, rand } from "./geo";

const tmpP = new THREE.Vector3();
const tmpT = new THREE.Vector3();
const tmpQ = new THREE.Quaternion();
const tmpM = new THREE.Matrix4();
const tmpS = new THREE.Vector3();
const FWD = new THREE.Vector3(1, 0, 0);
const Z_AXIS = new THREE.Vector3(0, 0, 1);
const flatV = new THREE.Vector3();
const pitchQ = new THREE.Quaternion();

/** Writes an instance matrix for a box whose local +x points along `dir`. */
function place(mesh: THREE.InstancedMesh, i: number, pos: THREE.Vector3, dir: THREE.Vector3, scale: THREE.Vector3) {
  flatV.set(dir.x, 0, dir.z);
  if (flatV.lengthSq() < 1e-8) flatV.set(1, 0, 0);
  flatV.normalize();
  tmpQ.setFromUnitVectors(FWD, flatV);
  // Pitch for ramps and climbs.
  if (Math.abs(dir.y) > 1e-4) tmpQ.multiply(pitchQ.setFromAxisAngle(Z_AXIS, Math.asin(Math.max(-1, Math.min(1, dir.y)))));
  tmpM.compose(pos, tmpQ, scale);
  mesh.setMatrixAt(i, tmpM);
}

/** IST hour of day for the simulation clock. */
const istHour = (ms: number) => ((ms / 3_600_000 + 5.5) % 24 + 24) % 24;

// ── Trains ──────────────────────────────────────────────────────────────────
interface TrainLine {
  route: TransitRoute;
  line: Polyline;
  cars: number;
  carLen: number;
  speed: number;
  dwell: number;
  headway: number;
  stops: number[];
  /** Cumulative time to reach each stop (arrival), seconds. */
  arrive: number[];
  runTime: number;
  colour: THREE.Color;
}

function makeLine(route: TransitRoute): TrainLine {
  const line = new Polyline(route.path);
  const suburban = route.kind === "suburban";
  const speed = suburban ? 1.5 : route.kind === "metro" ? 1.2 : 0.9; // world units / s (15, 12, 9 m/s)
  const dwell = suburban ? 20 : 25;
  const stops = [0, ...route.stops.map((s) => s.s).filter((s) => s > 5 && s < line.length - 5), line.length];
  const arrive: number[] = [0];
  for (let i = 1; i < stops.length; i++) arrive.push(arrive[i - 1] + (i > 1 ? dwell : 0) + (stops[i] - stops[i - 1]) / speed);
  return {
    route,
    line,
    cars: suburban ? 9 : route.kind === "metro" ? 6 : 4,
    carLen: suburban ? 0.21 : 0.2,
    speed,
    dwell,
    headway: suburban ? 240 : 360,
    stops,
    arrive,
    runTime: arrive[arrive.length - 1] + 60,
    colour: new THREE.Color(suburban ? route.color : route.kind === "metro" ? "#3d86c6" : "#d0679b"),
  };
}

/** Distance along the line after `t` seconds of a run (dwell at stops, constant speed between). */
function sAt(l: TrainLine, t: number): number {
  if (t <= 0) return 0;
  for (let i = 1; i < l.stops.length; i++) {
    const departPrev = l.arrive[i - 1] + (i > 1 ? l.dwell : 0);
    if (t < departPrev) return l.stops[i - 1];
    if (t < l.arrive[i]) return l.stops[i - 1] + (t - departPrev) * l.speed;
  }
  return l.line.length;
}

function Trains({ assets }: { assets: MumbaiAssets }) {
  const lines = useMemo(() => assets.transit.routes.filter((r) => r.path.length >= 6).map(makeLine), [assets]);
  const total = useMemo(() => lines.reduce((a, l) => a + Math.ceil(l.runTime / l.headway) * 2 * l.cars, 0), [lines]);
  const body = useRef<THREE.InstancedMesh>(null);
  const white = useMemo(() => new THREE.Color("#f3f1ec"), []);
  useLayoutEffect(() => {
    const m = body.current;
    if (!m) return;
    let i = 0;
    for (const l of lines) {
      const n = Math.ceil(l.runTime / l.headway) * 2;
      for (let k = 0; k < n * l.cars; k++) m.setColorAt(i++, (k % 2 === 0 ? l.colour : white.clone().lerp(l.colour, 0.35)));
    }
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }, [lines, white]);

  useFrame(() => {
    const m = body.current;
    if (!m) return;
    const now = Date.now() / 1000;
    let i = 0;
    const scale = new THREE.Vector3();
    for (const l of lines) {
      const n = Math.ceil(l.runTime / l.headway);
      scale.set(l.carLen * 0.95, l.route.kind === "monorail" ? 0.3 : 0.36, l.route.kind === "monorail" ? 0.26 : 0.32);
      for (let dir = 0; dir < 2; dir++) {
        for (let k = 0; k < n; k++) {
          const t = (((now + k * l.headway + dir * l.headway * 0.5) % (n * l.headway)) + n * l.headway) % (n * l.headway);
          const running = t < l.runTime - 60;
          const s0 = sAt(l, t);
          for (let c = 0; c < l.cars; c++) {
            if (!running) {
              tmpM.makeScale(0, 0, 0);
              m.setMatrixAt(i++, tmpM);
              continue;
            }
            const along = dir === 0 ? s0 - c * l.carLen : l.line.length - s0 + c * l.carLen;
            l.line.at(along, tmpP, tmpT);
            if (dir === 1) tmpT.negate();
            // Left-hand running: offset each direction to its own track.
            const off = 0.2 * (dir === 0 ? 1 : -1);
            tmpP.x += -tmpT.z * off;
            tmpP.z += tmpT.x * off;
            tmpP.y += 0.2;
            place(m, i++, tmpP, tmpT, scale);
          }
        }
      }
    }
    m.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh ref={body} args={[undefined, undefined, total]} castShadow frustumCulled={false}>
      <boxGeometry />
      <meshLambertMaterial color="#ffffff" />
    </instancedMesh>
  );
}

// ── Road traffic ────────────────────────────────────────────────────────────
const CLASS_WEIGHT: Record<string, number> = { motorway: 3, trunk: 2.6, primary: 2, secondary: 1.2, tertiary: 0.6, link: 0.4 };
const CLASS_SPEED: Record<string, number> = { motorway: 1.6, trunk: 1.3, primary: 1.0, secondary: 0.8, tertiary: 0.65, link: 0.7 };

interface Vehicle {
  lane: number;
  s0: number;
  speed: number;
  dir: 1 | -1;
  kind: 0 | 1 | 2 | 3; // car, taxi, bus, auto-rickshaw
}

function Traffic({ assets, count }: { assets: MumbaiAssets; count: number }) {
  const { lanes, vehicles } = useMemo(() => {
    const lanes = assets.transit.lanes
      .filter((l) => l.cls !== "minor" && l.pts.length >= 6)
      .map((l) => ({ ...l, line: new Polyline(l.pts) }))
      .filter((l) => l.line.length > 2);
    const weights = lanes.map((l) => l.line.length * (CLASS_WEIGHT[l.cls] ?? 0.5));
    const sum = weights.reduce((a, b) => a + b, 0);
    const cum: number[] = [];
    weights.reduce((a, w, i) => (cum[i] = a + w), 0);
    const vehicles: Vehicle[] = [];
    for (let i = 0; i < count; i++) {
      const r = rand(i * 3.1) * sum;
      let lo = 0;
      let hi = cum.length - 1;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (cum[mid] < r) lo = mid + 1;
        else hi = mid;
      }
      const lane = lanes[lo];
      const k = rand(i * 7.7);
      vehicles.push({
        lane: lo,
        s0: rand(i * 1.3) * lane.line.length,
        speed: (CLASS_SPEED[lane.cls] ?? 0.7) * (0.75 + rand(i * 5.1) * 0.5),
        dir: lane.oneway || rand(i * 9.9) < 0.5 ? 1 : -1,
        kind: k < 0.06 ? 2 : k < 0.3 ? 1 : k < 0.42 && lane.cls !== "motorway" ? 3 : 0,
      });
    }
    return { lanes, vehicles };
  }, [assets, count]);

  const cars = useRef<THREE.InstancedMesh>(null);
  const buses = useRef<THREE.InstancedMesh>(null);
  const nCars = vehicles.filter((v) => v.kind !== 2).length;
  const nBuses = vehicles.length - nCars;

  useLayoutEffect(() => {
    const palette = ["#f4f3ef", "#c9ccd0", "#8b9097", "#2e3135", "#b33a3a", "#3f6fb0"].map((c) => new THREE.Color(c));
    const taxi = new THREE.Color("#f0c43a");
    const auto = new THREE.Color("#9cc84a");
    const bus = new THREE.Color("#c7372f");
    let c = 0;
    let b = 0;
    vehicles.forEach((v, i) => {
      if (v.kind === 2) buses.current?.setColorAt(b++, bus);
      else cars.current?.setColorAt(c++, v.kind === 1 ? taxi : v.kind === 3 ? auto : palette[i % palette.length]);
    });
    if (cars.current?.instanceColor) cars.current.instanceColor.needsUpdate = true;
    if (buses.current?.instanceColor) buses.current.instanceColor.needsUpdate = true;
  }, [vehicles]);

  useFrame(() => {
    const cm = cars.current;
    const bm = buses.current;
    if (!cm || !bm) return;
    const visible = cameraState.distance < 1400;
    cm.visible = bm.visible = visible;
    if (!visible) return;
    const clock = Date.now();
    const now = clock / 1000;
    // Fewer vehicles late at night, most at the evening peak.
    const h = istHour(clock);
    const density = h < 5 ? 0.3 : h < 7 ? 0.5 : h < 11 ? 1 : h < 17 ? 0.8 : h < 22 ? 1 : 0.55;
    let c = 0;
    let b = 0;
    const carScale = new THREE.Vector3(0.42, 0.16, 0.19);
    const autoScale = new THREE.Vector3(0.28, 0.17, 0.15);
    const busScale = new THREE.Vector3(1.1, 0.34, 0.26);
    for (let i = 0; i < vehicles.length; i++) {
      const v = vehicles[i];
      const lane = lanes[v.lane];
      const L = lane.line.length;
      let s = (v.s0 + now * v.speed) % L;
      if (v.dir === -1) s = L - s;
      lane.line.at(s, tmpP, tmpT);
      if (v.dir === -1) tmpT.negate();
      // India drives on the left.
      const off = lane.oneway ? 0 : 0.32;
      tmpP.x += tmpT.z * off;
      tmpP.z += -tmpT.x * off;
      const scale = v.kind === 2 ? busScale : v.kind === 3 ? autoScale : carScale;
      tmpP.y += scale.y / 2 + 0.03;
      const hidden = rand(i * 0.37) > density;
      if (hidden) tmpS.set(0, 0, 0);
      else tmpS.copy(scale);
      if (v.kind === 2) place(bm, b++, tmpP, tmpT, tmpS);
      else place(cm, c++, tmpP, tmpT, tmpS);
    }
    cm.instanceMatrix.needsUpdate = true;
    bm.instanceMatrix.needsUpdate = true;
  });

  return (
    <group>
      <instancedMesh ref={cars} args={[undefined, undefined, Math.max(1, nCars)]} frustumCulled={false}>
        <boxGeometry />
        <meshLambertMaterial color="#ffffff" />
      </instancedMesh>
      <instancedMesh ref={buses} args={[undefined, undefined, Math.max(1, nBuses)]} frustumCulled={false} castShadow>
        <boxGeometry />
        <meshLambertMaterial color="#ffffff" />
      </instancedMesh>
    </group>
  );
}

// ── Ships, ferries and fishing boats ────────────────────────────────────────
function Boats({ assets }: { assets: MumbaiAssets }) {
  const routes = useMemo(
    () =>
      assets.maritime.routes.map((r) => {
        const flat: number[] = [];
        for (let i = 0; i < r.path.length; i += 2) flat.push(r.path[i], 0, r.path[i + 1]);
        return { ...r, line: new Polyline(flat) };
      }),
    [assets],
  );
  const boats = useMemo(() => routes.flatMap((r, ri) => Array.from({ length: r.kind === "fishing" ? 4 : r.kind === "ferry" ? 2 : 1 }, (_, k) => ({ ri, k }))), [routes]);
  const hulls = useRef<THREE.InstancedMesh>(null);
  const decks = useRef<THREE.InstancedMesh>(null);
  const anchored = assets.maritime.anchorages;

  useLayoutEffect(() => {
    const hull = { ferry: new THREE.Color("#f2f0ea"), cargo: new THREE.Color("#a7413a"), fishing: new THREE.Color("#3f7fb8") };
    const deck = { ferry: new THREE.Color("#3e78b5"), cargo: new THREE.Color("#d8a03b"), fishing: new THREE.Color("#e2d3a8") };
    boats.forEach(({ ri }, i) => {
      const kind = routes[ri].kind;
      hulls.current?.setColorAt(i, hull[kind]);
      decks.current?.setColorAt(i, deck[kind]);
    });
    anchored.forEach((_, j) => {
      hulls.current?.setColorAt(boats.length + j, hull.cargo);
      decks.current?.setColorAt(boats.length + j, j % 2 ? new THREE.Color("#4f8ec4") : deck.cargo);
    });
    for (const m of [hulls.current, decks.current]) if (m?.instanceColor) m.instanceColor.needsUpdate = true;
  }, [boats, routes, anchored]);

  useFrame(() => {
    const hm = hulls.current;
    const dm = decks.current;
    if (!hm || !dm) return;
    const now = Date.now() / 1000;
    boats.forEach(({ ri, k }, i) => {
      const r = routes[ri];
      const speed = r.kind === "cargo" ? 0.6 : r.kind === "ferry" ? 1.0 : 0.5;
      const L = r.line.length;
      const period = (2 * L) / speed + 120;
      const t = (now + k * (period / (k + 2)) + ri * 97) % period;
      // Out, pause, back, pause.
      const leg = L / speed;
      let s: number;
      let back = false;
      if (t < leg) s = t * speed;
      else if (t < leg + 60) s = L;
      else if (t < 2 * leg + 60) {
        s = L - (t - leg - 60) * speed;
        back = true;
      } else s = 0;
      r.line.at(s, tmpP, tmpT);
      if (back) tmpT.negate();
      const size = r.kind === "cargo" ? [7, 0.7, 1.2] : r.kind === "ferry" ? [2.2, 0.45, 0.7] : [0.9, 0.22, 0.32];
      const lateral = r.kind === "fishing" ? (k - 1.5) * 1.6 : 0;
      tmpP.x += -tmpT.z * lateral;
      tmpP.z += tmpT.x * lateral;
      tmpP.y = size[1] / 2 - 0.05 + Math.sin(now * 1.3 + i) * 0.03;
      place(hm, i, tmpP, tmpT, tmpS.set(size[0], size[1], size[2]));
      tmpP.y += size[1] * 0.75;
      place(dm, i, tmpP, tmpT, tmpS.set(size[0] * (r.kind === "cargo" ? 0.7 : 0.45), size[1] * 0.8, size[2] * 0.8));
    });
    anchored.forEach((p, j) => {
      const i = boats.length + j;
      tmpP.set(p[0], 0.3 + Math.sin(now * 0.7 + j) * 0.03, p[1]);
      tmpT.set(Math.cos(j * 1.7 + now * 0.002), 0, Math.sin(j * 1.7 + now * 0.002));
      place(hm, i, tmpP, tmpT, tmpS.set(9, 0.8, 1.5));
      tmpP.y += 0.7;
      place(dm, i, tmpP, tmpT, tmpS.set(6, 0.8, 1.2));
    });
    hm.instanceMatrix.needsUpdate = true;
    dm.instanceMatrix.needsUpdate = true;
  });

  const n = boats.length + anchored.length;
  return (
    <group>
      <instancedMesh ref={hulls} args={[undefined, undefined, n]} castShadow frustumCulled={false}>
        <boxGeometry />
        <meshLambertMaterial color="#ffffff" />
      </instancedMesh>
      <instancedMesh ref={decks} args={[undefined, undefined, n]} castShadow frustumCulled={false}>
        <boxGeometry />
        <meshLambertMaterial color="#ffffff" />
      </instancedMesh>
    </group>
  );
}

// ── Aircraft on runway 09/27 ────────────────────────────────────────────────
function Aircraft({ assets }: { assets: MumbaiAssets }) {
  const runway = useMemo(() => {
    const rws = assets.landmarks.runways
      .map((r) => {
        const p = r.pts;
        const a = new THREE.Vector3(p[0], 0, p[1]);
        const b = new THREE.Vector3(p[p.length - 2], 0, p[p.length - 1]);
        return { ref: r.ref, a, b, len: a.distanceTo(b) };
      })
      .sort((x, y) => y.len - x.len);
    return rws[0] ?? null;
  }, [assets]);
  const plane = useMemo(() => {
    const body = new THREE.CylinderGeometry(0.2, 0.2, 3.8, 8).rotateZ(Math.PI / 2);
    const nose = new THREE.ConeGeometry(0.2, 0.5, 8).rotateZ(-Math.PI / 2).translate(2.15, 0, 0);
    const wings = new THREE.BoxGeometry(0.9, 0.05, 3.6).translate(0.1, -0.05, 0);
    const tail = new THREE.BoxGeometry(0.5, 0.7, 0.05).translate(-1.7, 0.35, 0);
    const stab = new THREE.BoxGeometry(0.4, 0.04, 1.3).translate(-1.7, 0.05, 0);
    const g = new THREE.BufferGeometry();
    const parts = [body, nose, wings, tail, stab].map((p) => p.toNonIndexed());
    const pos = new Float32Array(parts.reduce((a, p) => a + p.attributes.position.array.length, 0));
    let o = 0;
    for (const p of parts) {
      pos.set(p.attributes.position.array as Float32Array, o);
      o += p.attributes.position.array.length;
    }
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.computeVertexNormals();
    return g;
  }, []);
  const ref = useRef<THREE.InstancedMesh>(null);

  useFrame(() => {
    const m = ref.current;
    if (!m || !runway) return;
    const now = Date.now() / 1000;
    const dir = tmpT.copy(runway.b).sub(runway.a).normalize().clone();
    const groundY = 0.25;
    // 0: departure toward b, 1: arrival from a's side (landing toward b), 2: parked.
    for (let i = 0; i < 2; i++) {
      const cycle = 150;
      const t = (now + i * 75) % cycle;
      const p = tmpP;
      const d = dir.clone();
      if (i === 0) {
        // Take-off roll (accelerating), rotate at 70 %, climb out.
        const roll = 35;
        if (t < roll) {
          const k = (t / roll) ** 2;
          p.copy(runway.a).addScaledVector(dir, runway.len * 0.7 * k);
          p.y = groundY;
        } else {
          const k = t - roll;
          p.copy(runway.a).addScaledVector(dir, runway.len * 0.7 + k * 7);
          p.y = groundY + Math.min(260, k * k * 0.04 + k * 0.6);
          d.y = 0.12;
          d.normalize();
        }
      } else {
        // Approach from beyond `a`, touch down at 15 %, roll out.
        const approach = 70;
        if (t < approach) {
          const k = approach - t;
          p.copy(runway.a).addScaledVector(dir, runway.len * 0.15 - k * 6.5);
          p.y = groundY + k * 1.6;
          d.y = -0.08;
          d.normalize();
        } else {
          const k = Math.min(1, (t - approach) / 40);
          p.copy(runway.a).addScaledVector(dir, runway.len * (0.15 + 0.55 * (1 - (1 - k) ** 2)));
          p.y = groundY;
        }
      }
      place(m, i, p, d, tmpS.set(1, 1, 1));
    }
    m.instanceMatrix.needsUpdate = true;
  });

  if (!runway) return null;
  return (
    <instancedMesh ref={ref} args={[plane, undefined, 2]} castShadow frustumCulled={false}>
      <meshLambertMaterial color="#f5f6f8" />
    </instancedMesh>
  );
}

export function Life({ assets, trafficCount }: { assets: MumbaiAssets; trafficCount: number }) {
  const layers = useMumbaiStore((s) => s.layers);
  return (
    <group>
      {layers.rail && <Trains assets={assets} />}
      {layers.traffic && <Traffic assets={assets} count={trafficCount} />}
      {layers.maritime && <Boats assets={assets} />}
      {layers.traffic && <Aircraft assets={assets} />}
    </group>
  );
}
