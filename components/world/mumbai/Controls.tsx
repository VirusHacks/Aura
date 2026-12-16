"use client";

import { useEffect, useRef } from "react";
import { CameraControls, CameraControlsImpl } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { mumbaiToWorld } from "@/lib/cities/mumbai-bounds";
import { useMumbaiStore, type CameraView, type ZoomLevel } from "@/store/mumbai-store";
import type { MumbaiAssets } from "./assets";
import { buildingOfTriangle, tileRegistry } from "./Buildings";
import { cameraState, pickables } from "./camera-state";
import { groundY, zoneIndexAt } from "./geo";
import { labelBus } from "./labels";

const { ACTION } = CameraControlsImpl;

// Seen from over the Arabian Sea looking east: the long north–south city runs
// across a wide screen, with the western seafront in the foreground.
export const OVERVIEW: CameraView = (() => {
  const [x, z] = mumbaiToWorld(19.075, 72.875);
  return { target: [x, 0, z], distance: 4700, polar: 0.74, azimuth: -1.42 };
})();

function apply(c: CameraControls, v: CameraView, smooth: boolean) {
  const polar = v.polar ?? c.polarAngle;
  const az = v.azimuth ?? c.azimuthAngle;
  const [tx, ty, tz] = v.target;
  const d = v.distance;
  return c.setLookAt(tx + d * Math.sin(polar) * Math.sin(az), ty + d * Math.cos(polar), tz + d * Math.sin(polar) * Math.cos(az), tx, ty, tz, smooth);
}

const zoomFor = (d: number): ZoomLevel => (d > 2200 ? "city" : d > 700 ? "district" : d > 160 ? "neighbourhood" : "street");

/** Strategy-game camera: drag to pan, right-drag to rotate, wheel zooms toward the cursor. */
export function MumbaiCamera({ assets }: { assets: MumbaiAssets }) {
  const ref = useRef<CameraControls>(null);
  const request = useMumbaiStore((s) => s.cameraRequest);
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    c.mouseButtons.left = ACTION.SCREEN_PAN;
    c.mouseButtons.right = ACTION.ROTATE;
    c.mouseButtons.middle = ACTION.DOLLY;
    c.mouseButtons.wheel = ACTION.DOLLY;
    c.touches.one = ACTION.TOUCH_SCREEN_PAN;
    c.touches.two = ACTION.TOUCH_DOLLY_ROTATE;
    c.touches.three = ACTION.TOUCH_DOLLY_ROTATE;
    c.minDistance = 6;
    c.maxDistance = 6000;
    c.minPolarAngle = 0.08;
    c.maxPolarAngle = 1.38;
    c.dollyToCursor = true;
    c.dollySpeed = 0.7;
    c.truckSpeed = 1.6;
    c.smoothTime = 0.45;
    c.draggingSmoothTime = 0.1;
    const w = assets.meta.world;
    c.setBoundary(new THREE.Box3(new THREE.Vector3(w.minX - 200, -10, w.minZ - 200), new THREE.Vector3(w.maxX + 200, 400, w.maxZ + 200)));
    c.boundaryFriction = 0.2;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) void apply(c, OVERVIEW, false);
    else {
      void apply(c, { ...OVERVIEW, distance: 5600, polar: 0.35 }, false);
      requestAnimationFrame(() => void apply(c, OVERVIEW, true));
    }
  }, [assets]);

  useEffect(() => {
    if (request && ref.current) void apply(ref.current, request.view, true);
  }, [request]);

  // Keyboard: WASD/arrows pan, Q/E rotate, +/- zoom, R resets the view.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const c = ref.current;
      const el = e.target as HTMLElement | null;
      if (!c || (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable))) return;
      const step = c.distance * 0.08;
      switch (e.key) {
        case "ArrowUp":
        case "w":
          void c.forward(step, true);
          break;
        case "ArrowDown":
        case "s":
          void c.forward(-step, true);
          break;
        case "ArrowLeft":
        case "a":
          void c.truck(-step, 0, true);
          break;
        case "ArrowRight":
        case "d":
          void c.truck(step, 0, true);
          break;
        case "q":
          void c.rotate(0.15, 0, true);
          break;
        case "e":
          void c.rotate(-0.15, 0, true);
          break;
        case "+":
        case "=":
          void c.dolly(c.distance * 0.25, true);
          break;
        case "-":
          void c.dolly(-c.distance * 0.3, true);
          break;
        case "r":
          void apply(c, OVERVIEW, true);
          break;
        default:
          return;
      }
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const level = useRef<ZoomLevel>("city");
  useFrame(() => {
    const c = ref.current;
    if (!c) return;
    c.getTarget(cameraState.target);
    // Keep the orbit point on the ground so rotation pivots around what you look at.
    cameraState.distance = c.distance;
    cameraState.azimuth = c.azimuthAngle;
    cameraState.polar = c.polarAngle;
    // Depth range follows the zoom so the large world keeps depth precision up close.
    const near = Math.min(20, Math.max(0.2, c.distance * 0.006));
    const far = c.distance * 6 + 3000;
    if (Math.abs(camera.near - near) / near > 0.05 || camera.far !== far) {
      camera.near = near;
      camera.far = far;
      camera.updateProjectionMatrix();
    }
    const z = zoomFor(c.distance);
    if (z !== level.current) {
      level.current = z;
      useMumbaiStore.getState().setZoomLevel(z);
    }
  });

  return <CameraControls ref={ref} makeDefault />;
}

/** Ground point under a ray (iterates on the terrain height), or null when looking at the sky. */
function groundHit(ray: THREE.Ray, assets: MumbaiAssets): THREE.Vector3 | null {
  if (ray.direction.y >= -1e-4) return null;
  let h = 1;
  const p = new THREE.Vector3();
  for (let i = 0; i < 5; i++) {
    const t = (h - ray.origin.y) / ray.direction.y;
    if (t < 0) return null;
    ray.at(t, p);
    h = groundY(assets.terrain, p.x, p.z);
  }
  return p;
}

/** Click to select (building, landmark, station or zone), hover to highlight a zone. */
export function Interaction({ assets }: { assets: MumbaiAssets }) {
  const { gl, camera } = useThree();
  const raster = useRef({ data: assets.zoneIds.image.data as Uint8Array, cols: assets.zones.cols, rows: assets.zones.rows, x0: assets.zones.x0, z0: assets.zones.z0, cell: assets.zones.cell });

  useEffect(() => {
    const el = gl.domElement;
    const ray = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    let down: { x: number; y: number; t: number } | null = null;
    let pendingMove: PointerEvent | null = null;
    let raf = 0;
    const toRay = (e: PointerEvent | MouseEvent) => {
      const r = el.getBoundingClientRect();
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      return ray;
    };
    const zoneAt = (p: THREE.Vector3 | null) => {
      if (!p) return null;
      const idx = zoneIndexAt(raster.current, p.x, p.z);
      return idx > 0 ? (assets.zones.zones[idx - 1]?.id ?? null) : null;
    };
    const pick = (e: PointerEvent) => {
      const r = toRay(e);
      const ground = groundHit(r.ray, assets);
      const groundDist = ground ? ground.distanceTo(r.ray.origin) : Infinity;
      const hits = r.intersectObjects([...pickables], true);
      const store = useMumbaiStore.getState();
      for (const h of hits) {
        if (h.distance > groundDist + 2) break;
        let o: THREE.Object3D | null = h.object;
        while (o && !o.userData.landmark && !o.userData.station && !o.userData.tile) o = o.parent;
        if (!o) continue;
        if (o.userData.landmark) return store.select({ kind: "landmark", id: o.userData.landmark as string });
        if (o.userData.station) return store.select({ kind: "station", id: o.userData.station as string });
        const tile = tileRegistry.get(o.userData.tile as string);
        if (tile && h.faceIndex !== undefined && h.faceIndex !== null) {
          const i = buildingOfTriangle(tile.triStart, h.faceIndex);
          const info = tile.info.subarray(i * 4, i * 4 + 4);
          return store.select({
            kind: "building",
            tile: tile.id,
            index: i,
            name: info[3] > 0 ? tile.names[info[3] - 1] : "",
            heightM: info[0] / 10,
            levels: info[1] & 255,
            estimated: (info[1] & 256) !== 0,
            type: tile.types[info[2]] ?? "building",
            at: [h.point.x, h.point.y, h.point.z],
          });
        }
      }
      const zone = zoneAt(ground);
      store.select(zone ? { kind: "zone", id: zone } : null);
    };
    const onDown = (e: PointerEvent) => {
      down = { x: e.clientX, y: e.clientY, t: performance.now() };
    };
    const onUp = (e: PointerEvent) => {
      if (!down || e.button !== 0) return;
      const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
      if (moved < 6 && performance.now() - down.t < 700) pick(e);
      down = null;
    };
    const hover = () => {
      raf = 0;
      if (!pendingMove) return;
      const e = pendingMove;
      pendingMove = null;
      const z = zoneAt(groundHit(toRay(e).ray, assets));
      const s = useMumbaiStore.getState();
      if (z !== s.hoverZone) s.setHoverZone(z);
      el.style.cursor = z ? "pointer" : "";
    };
    const onMove = (e: PointerEvent) => {
      if (e.buttons) return;
      pendingMove = e;
      if (!raf) raf = requestAnimationFrame(hover);
    };
    const onLeave = () => useMumbaiStore.getState().setHoverZone(null);
    el.addEventListener("pointerdown", onDown);
    el.addEventListener("pointerup", onUp);
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerleave", onLeave);
    return () => {
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointerup", onUp);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerleave", onLeave);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [gl, camera, assets]);
  return null;
}

/** Projects label anchors to screen space each frame and declutters them. */
export function LabelProjector() {
  const { camera, size } = useThree();
  const v = new THREE.Vector3();
  useFrame(() => {
    labelBus.frame++;
    if (labelBus.frame % 2) return;
    const d = cameraState.distance;
    const list = [...labelBus.anchors.entries()].sort((a, b) => b[1].priority - a[1].priority);
    const occupied: [number, number, number, number][] = [];
    for (const [key, a] of list) {
      let visible = d >= a.minDist && d <= a.maxDist;
      let x = 0;
      let y = 0;
      if (visible) {
        v.set(a.x, a.y, a.z).project(camera);
        visible = v.z < 1 && v.x > -1.1 && v.x < 1.1 && v.y > -1.1 && v.y < 1.1;
        x = ((v.x + 1) / 2) * size.width;
        y = ((1 - v.y) / 2) * size.height;
      }
      if (visible) {
        const w = a.kind === "zone" ? 118 : a.kind === "station" ? 96 : 132;
        const box: [number, number, number, number] = [x - w / 2, y - 26, x + w / 2, y + 2];
        if (occupied.some((o) => box[0] < o[2] && box[2] > o[0] && box[1] < o[3] && box[3] > o[1])) visible = false;
        else occupied.push(box);
      }
      labelBus.screen.set(key, { x, y, visible });
    }
  });
  return null;
}
