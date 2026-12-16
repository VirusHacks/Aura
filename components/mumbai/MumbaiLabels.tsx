"use client";

import { useEffect, useRef } from "react";
import { Landmark, Radio } from "lucide-react";
import { MUMBAI_ZONES } from "@/data/mumbai-zones";
import { getAqiBand } from "@/lib/aqi";
import { metricIndex, metricValue, stationAqi } from "@/lib/cities/mumbai-air";
import { useMumbaiStore } from "@/store/mumbai-store";
import { labelBus } from "../world/mumbai/labels";
import { flyToLandmark, flyToZone, useGeoIndex } from "./navigation";

/** DOM labels pinned to 3D anchors; positions come from the scene each frame. */
export function MumbaiLabels() {
  const root = useRef<HTMLDivElement>(null);
  const zones = useMumbaiStore((s) => s.zones);
  const metric = useMumbaiStore((s) => s.metric);
  const selection = useMumbaiStore((s) => s.selection);
  const hover = useMumbaiStore((s) => s.hoverZone);
  const live = useMumbaiStore((s) => s.live);
  const layers = useMumbaiStore((s) => s.layers);
  const geo = useGeoIndex();

  useEffect(() => {
    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const el = root.current;
      if (!el) return;
      for (const child of Array.from(el.children) as HTMLElement[]) {
        const key = child.dataset.key!;
        const s = labelBus.screen.get(key);
        if (!s || !s.visible) {
          if (child.style.display !== "none") child.style.display = "none";
          continue;
        }
        child.style.display = "";
        child.style.transform = `translate(${s.x}px, ${s.y}px) translate(-50%, -100%)`;
      }
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  if (!geo || !layers.labels) return <div ref={root} />;
  const selZone = selection?.kind === "zone" ? selection.id : null;
  return (
    <div ref={root} className="absolute inset-0">
      {MUMBAI_ZONES.map((z) => {
        const a = zones[z.id];
        const v = a ? metricValue(a, metric) : null;
        const idx = a ? metricIndex(a, metric) : null;
        const band = idx === null ? null : getAqiBand(idx);
        return (
          <button
            key={z.id}
            data-key={`zone:${z.id}`}
            type="button"
            className={`aq-label pointer-events-auto absolute left-0 top-0 ${selZone === z.id ? "is-selected" : hover === z.id ? "is-hovered" : ""}`}
            style={{ display: "none", willChange: "transform" }}
            onClick={() => flyToZone(z.id)}
            aria-label={`${z.name}: ${v === null ? "no data" : v}`}
          >
            <span className="aq-label__chip" style={band ? { background: band.color, color: band.ink } : { background: "repeating-linear-gradient(45deg,#8a8a8a 0 3px,#b5b5b5 3px 6px)", color: "#fff" }}>
              {v ?? "—"}
            </span>
            <span className="aq-label__name pr-2">{z.name}</span>
          </button>
        );
      })}
      {geo.landmarks.map((l) => (
        <button
          key={l.id}
          data-key={`landmark:${l.id}`}
          type="button"
          className={`aq-source pointer-events-auto absolute left-0 top-0 ${selection?.kind === "landmark" && selection.id === l.id ? "is-selected" : ""}`}
          style={{ display: "none", willChange: "transform", ["--src" as string]: "var(--accent)" }}
          onClick={() => flyToLandmark(l.id)}
        >
          <Landmark size={12} />
          {l.name}
        </button>
      ))}
      {layers.stations &&
        (live?.stations ?? []).map((s) => {
          const a = stationAqi(s);
          return (
            <button
              key={s.id}
              data-key={`station:${s.id}`}
              type="button"
              className="aq-source pointer-events-auto absolute left-0 top-0"
              style={{ display: "none", willChange: "transform", ["--src" as string]: a === null ? "#888" : getAqiBand(a).color }}
              onClick={() => useMumbaiStore.getState().select({ kind: "station", id: s.id })}
            >
              <Radio size={12} />
              <span className="max-w-[120px] truncate">{s.name.split(",")[0]}</span>
              <span className="aq-num font-semibold">{a ?? "—"}</span>
            </button>
          );
        })}
    </div>
  );
}
