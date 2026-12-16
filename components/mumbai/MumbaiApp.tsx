"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { resolveMumbaiLighting, useMumbaiStore } from "@/store/mumbai-store";
import type { LiveHistoryPoint, LiveSnapshot } from "@/types/live";
import { MumbaiLabels } from "./MumbaiLabels";
import { MumbaiMinimap } from "./MumbaiMinimap";
import { MumbaiTopBar } from "./MumbaiTopBar";
import { MumbaiBottom, MumbaiDetailPanel, MumbaiHelp, MumbaiKpis, MumbaiLegend, MumbaiLoading } from "./panels";

// The WebGL world is client-only and code-split away from the dashboard.
const MumbaiCanvas = dynamic(() => import("../world/mumbai/MumbaiCanvas"), { ssr: false });

const LIVE_REFRESH_MS = 10 * 60_000;

/** Mumbai's live snapshot and recorded history, from the city-scoped API (never Delhi's). */
function useMumbaiLive() {
  useEffect(() => {
    let ctrl = new AbortController();
    const s = () => useMumbaiStore.getState();
    const load = () => {
      ctrl.abort();
      ctrl = new AbortController();
      if (!s().live) s().setLiveStatus("loading");
      fetch("/api/air-quality/live?city=mumbai", { signal: ctrl.signal })
        .then(async (res) => {
          const body = (await res.json()) as LiveSnapshot & { error?: string };
          if (!res.ok || body.version !== 1) throw new Error(body.error ?? `HTTP ${res.status}`);
          s().setLive(body);
          const h = await fetch("/api/air-quality/history?city=mumbai", { signal: ctrl.signal }).then((r) => r.json() as Promise<{ points?: LiveHistoryPoint[] }>);
          if (Array.isArray(h.points)) s().setHistory(h.points);
        })
        .catch((err: unknown) => {
          if (ctrl.signal.aborted) return;
          s().setLiveStatus(s().live ? "ready" : "error", err instanceof Error ? err.message : "Live data unavailable");
        });
    };
    load();
    const id = setInterval(load, LIVE_REFRESH_MS);
    return () => {
      clearInterval(id);
      ctrl.abort();
    };
  }, []);
}

export default function MumbaiApp() {
  useMumbaiLive();
  const [help, setHelp] = useState(false);
  const lighting = useMumbaiStore((s) => resolveMumbaiLighting(s.lighting, Math.floor(s.clock / 60_000) * 60_000));
  const hasSelection = useMumbaiStore((s) => s.selection !== null);

  // Phones start with the bottom tabs collapsed so the map is visible.
  useEffect(() => {
    if (window.matchMedia("(max-width: 767px)").matches) useMumbaiStore.getState().setBottomOpen(false);
  }, []);
  useEffect(() => {
    const tick = () => useMumbaiStore.getState().tick(Date.now());
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    document.documentElement.classList.add("aq-lock");
    return () => document.documentElement.classList.remove("aq-lock");
  }, []);
  useEffect(() => {
    document.documentElement.dataset.lighting = lighting;
    return () => {
      document.documentElement.dataset.lighting = "day";
    };
  }, [lighting]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (help) setHelp(false);
      else useMumbaiStore.getState().select(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [help]);

  return (
    <main className="aq-app fixed inset-0 overflow-hidden">
      <div className="aq-sky" aria-hidden>
        <div className="aq-sky__day" style={{ opacity: lighting === "day" ? 1 : 0 }} />
        <div className="aq-sky__sunset" style={{ opacity: lighting === "sunset" ? 1 : 0 }} />
        <div className="aq-sky__night" style={{ opacity: lighting === "night" ? 1 : 0 }} />
      </div>

      <div className="absolute inset-0 z-10">
        <MumbaiCanvas />
      </div>

      <div className="pointer-events-none absolute inset-0 z-[15] overflow-hidden">
        <MumbaiLabels />
      </div>

      <div className="pointer-events-none absolute inset-0 z-20">
        <MumbaiTopBar onHelp={() => setHelp(true)} />

        <div className="absolute left-3 right-3 top-[124px] md:right-auto lg:top-[76px]">
          <MumbaiKpis />
        </div>

        <div className="absolute left-3 top-[196px] hidden lg:block">
          <MumbaiMinimap />
        </div>

        <div className="absolute bottom-[132px] right-3 top-[124px] hidden w-[352px] flex-col md:flex lg:top-[76px]">
          <MumbaiDetailPanel />
        </div>

        <div className="absolute bottom-3 left-3 right-3 md:right-[376px] md:max-w-[820px]">
          <MumbaiBottom />
        </div>

        <div className="absolute bottom-3 right-3 hidden w-[352px] md:block">
          <MumbaiLegend />
        </div>

        {hasSelection && (
          <div className="aq-rise absolute inset-x-0 bottom-0 z-30 max-h-[60vh] md:hidden">
            <MumbaiDetailPanel mobile />
          </div>
        )}
        {help && <MumbaiHelp onClose={() => setHelp(false)} />}
      </div>

      <MumbaiLoading />
    </main>
  );
}
