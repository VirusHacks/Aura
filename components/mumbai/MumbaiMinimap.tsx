"use client";

import { useEffect, useRef } from "react";
import { getAqiBand } from "@/lib/aqi";
import { metricIndex } from "@/lib/cities/mumbai-air";
import { useMumbaiStore } from "@/store/mumbai-store";
import { cameraState } from "../world/mumbai/camera-state";
import { flyToPoint, useGeoIndex } from "./navigation";

const W = 150;

/** Overview map: land-cover image, zone values as dots, and the camera's view point. Click to fly there. */
export function MumbaiMinimap() {
  const geo = useGeoIndex();
  const canvas = useRef<HTMLCanvasElement>(null);
  const img = useRef<HTMLImageElement | null>(null);
  const zones = useMumbaiStore((s) => s.zones);
  const metric = useMumbaiStore((s) => s.metric);
  const H = geo ? Math.round((W * geo.world.depth) / geo.world.width) : 220;

  useEffect(() => {
    const i = new Image();
    i.src = "/geo/mumbai/ground-2k.png";
    img.current = i;
  }, []);

  useEffect(() => {
    if (!geo) return;
    let raf = 0;
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const c = canvas.current;
      const ctx = c?.getContext("2d");
      if (!c || !ctx) return;
      const sx = W / geo.world.width;
      const sz = H / geo.world.depth;
      ctx.clearRect(0, 0, W, H);
      if (img.current?.complete) ctx.drawImage(img.current, 0, 0, W, H);
      for (const z of geo.zones) {
        const a = zones[z.id];
        const v = a ? metricIndex(a, metric) : null;
        ctx.beginPath();
        ctx.arc((z.anchor[0] - geo.world.minX) * sx, (z.anchor[1] - geo.world.minZ) * sz, 2.6, 0, Math.PI * 2);
        ctx.fillStyle = v === null ? "#9a9a9a" : getAqiBand(v).color;
        ctx.fill();
      }
      const t = cameraState.target;
      const x = (t.x - geo.world.minX) * sx;
      const y = (t.z - geo.world.minZ) * sz;
      const r = Math.max(4, Math.min(40, cameraState.distance * 0.45 * sx));
      ctx.strokeStyle = "#0e7490";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.stroke();
      // View direction.
      const az = cameraState.azimuth;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - Math.sin(az) * r, y - Math.cos(az) * r);
      ctx.stroke();
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [geo, zones, metric, H]);

  if (!geo) return null;
  return (
    <div className="aq-panel pointer-events-auto overflow-hidden p-1.5">
      <canvas
        ref={canvas}
        width={W}
        height={H}
        className="block cursor-crosshair rounded-[8px]"
        style={{ width: W, height: H }}
        aria-label="Minimap: click to move the camera"
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          const x = geo.world.minX + ((e.clientX - r.left) / r.width) * geo.world.width;
          const z = geo.world.minZ + ((e.clientY - r.top) / r.height) * geo.world.depth;
          flyToPoint(x, z, Math.min(900, Math.max(300, cameraState.distance)));
        }}
      />
    </div>
  );
}
