"use client";

import { useEffect } from "react";
import dynamic from "next/dynamic";
import { resolveLighting } from "@/lib/lighting";
import { parseZoneDataset } from "@/lib/zone-schema";
import { useSimStore } from "@/store/simulation-store";
import { AqiLegend, MapControls } from "./dashboard/AqiLegend";
import { BottomPanel } from "./dashboard/BottomPanel";
import { GestureHint, HelpPanel } from "./dashboard/HelpPanel";
import { KpiCards } from "./dashboard/KpiCards";
import { LoadingScreen } from "./dashboard/LoadingScreen";
import { QuickNav } from "./dashboard/QuickNav";
import { SceneLabels } from "./dashboard/SceneLabels";
import { SelectedZonePanel } from "./dashboard/SelectedZonePanel";
import { TimelineControls } from "./dashboard/TimelineControls";
import { TopNavigation } from "./dashboard/TopNavigation";
import { LiveController } from "./live/LiveController";
import { AlertToast, LivePanel } from "./live/LivePanel";
import { useLiveStore } from "@/store/live-store";
import type { LiveHistoryPoint, LiveSnapshot } from "@/types/live";

// The WebGL scene is client-only and code-split away from the dashboard.
const CityCanvas = dynamic(() => import("./world/CityCanvas"), { ssr: false });

function useDataset() {
  const setDataset = useSimStore((s) => s.setDataset);
  const setStatus = useSimStore((s) => s.setDatasetStatus);
  useEffect(() => {
    const ctrl = new AbortController();
    setStatus("loading");
    fetch("/api/air-quality/zones", { signal: ctrl.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const body = (await res.json()) as { fallbackReason?: string };
        setDataset(parseZoneDataset(body), "ready", body.fallbackReason ?? null);
      })
      .catch((err: unknown) => {
        if (ctrl.signal.aborted) return;
        setStatus("error", err instanceof Error ? err.message : "Failed to load");
      });
    return () => ctrl.abort();
  }, [setDataset, setStatus]);
}

const LIVE_REFRESH_MS = 10 * 60_000;

/** Loads the live snapshot (AWS pipeline when deployed) and refreshes it while the page is open. */
function useLiveData() {
  const setLiveSnapshot = useSimStore((s) => s.setLiveSnapshot);
  const setLiveStatus = useSimStore((s) => s.setLiveStatus);
  const setLiveHistory = useSimStore((s) => s.setLiveHistory);
  useEffect(() => {
    let ctrl = new AbortController();
    const load = () => {
      ctrl.abort();
      ctrl = new AbortController();
      if (!useSimStore.getState().live) setLiveStatus("loading");
      fetch("/api/air-quality/live", { signal: ctrl.signal })
        .then(async (res) => {
          const body = (await res.json()) as LiveSnapshot & { error?: string };
          if (!res.ok || body.version !== 1) throw new Error(body.error ?? `HTTP ${res.status}`);
          setLiveSnapshot(body);
          // Recorded history for the timeline (best effort: the timeline starts at "now" without it).
          const h = await fetch("/api/air-quality/history", { signal: ctrl.signal }).then((r) => r.json() as Promise<{ points?: LiveHistoryPoint[] }>);
          if (Array.isArray(h.points)) setLiveHistory(h.points);
        })
        .catch((err: unknown) => {
          if (ctrl.signal.aborted) return;
          // Keep showing the last good snapshot; only report the failure.
          setLiveStatus(useSimStore.getState().live ? "ready" : "error", err instanceof Error ? err.message : "Live data unavailable");
        });
    };
    load();
    const id = setInterval(load, LIVE_REFRESH_MS);
    return () => {
      clearInterval(id);
      ctrl.abort();
    };
  }, [setLiveSnapshot, setLiveStatus, setLiveHistory]);
}

function useGlobalEffects() {
  const lighting = useSimStore((s) => s.lighting);
  const timeIndex = useSimStore((s) => s.timeIndex);
  const resolved = resolveLighting(lighting, timeIndex);

  useEffect(() => {
    let stored = false;
    try {
      stored = window.localStorage.getItem("aeroscope-ui") !== null;
    } catch {
      stored = false;
    }
    void Promise.resolve(useSimStore.persist.rehydrate()).then(() => {
      // Respect the OS preference unless the viewer already chose a setting.
      if (!stored && window.matchMedia("(prefers-reduced-motion: reduce)").matches) useSimStore.getState().setReducedMotion(true);
    });
    if (window.matchMedia("(max-width: 767px)").matches) useSimStore.getState().setBottomOpen(false);
  }, []);

  // Lock page scroll only while the simulation is the visible route. Next.js keeps
  // hidden routes mounted (Activity), so a CSS :has() check would outlive it.
  useEffect(() => {
    document.documentElement.classList.add("aq-lock");
    return () => document.documentElement.classList.remove("aq-lock");
  }, []);

  useEffect(() => {
    document.documentElement.dataset.lighting = resolved;
    // Hand pages outside the simulation the default day palette back.
    return () => {
      document.documentElement.dataset.lighting = "day";
    };
  }, [resolved]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      const s = useSimStore.getState();
      if (s.helpOpen) s.setHelpOpen(false);
      else if (s.selection) s.select(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return resolved;
}

export default function AeroscopeApp() {
  useDataset();
  useLiveData();
  const lighting = useGlobalEffects();
  const hasSelection = useSimStore((s) => s.selection !== null);
  const livePanelOpen = useLiveStore((s) => s.panelOpen);

  return (
    <main className="aq-app fixed inset-0 overflow-hidden">
      <div className="aq-sky" aria-hidden>
        <div className="aq-sky__day" style={{ opacity: lighting === "day" ? 1 : 0 }} />
        <div className="aq-sky__sunset" style={{ opacity: lighting === "sunset" ? 1 : 0 }} />
        <div className="aq-sky__night" style={{ opacity: lighting === "night" ? 1 : 0 }} />
      </div>

      <div className="absolute inset-0 z-10">
        <CityCanvas />
      </div>

      {/* 3D-anchored labels: plain DOM, positioned each frame by the scene. */}
      <div className="pointer-events-none absolute inset-0 z-[15] overflow-hidden">
        <SceneLabels />
      </div>

      {/* HUD: the container ignores the pointer so the city stays draggable between panels. */}
      <div className="pointer-events-none absolute inset-0 z-20">
        <TopNavigation />

        <div className="absolute left-3 right-3 top-[76px] md:right-auto md:w-auto">
          <KpiCards />
        </div>

        {!livePanelOpen && (
          <div className="absolute left-3 top-[188px] hidden lg:block">
            <QuickNav />
          </div>
        )}
        <LivePanel />
        <AlertToast />

        {/* Right detail panel (desktop) */}
        <div className="absolute bottom-[112px] right-3 top-[76px] hidden w-[352px] flex-col justify-start md:flex">
          <SelectedZonePanel />
        </div>

        {/* Bottom dock */}
        <div className="absolute bottom-3 left-3 right-3 flex flex-col gap-2 md:right-[376px] md:max-w-[780px]">
          <TimelineControls />
          <BottomPanel />
        </div>

        {/* Legend + camera controls */}
        <div className="absolute bottom-3 right-3 hidden w-[352px] md:block">
          <AqiLegend />
        </div>
        <div className="absolute right-[376px] top-[76px] hidden md:block">
          <MapControls />
        </div>

        {/* Mobile bottom sheet for details */}
        {hasSelection && (
          <div className="aq-rise absolute inset-x-0 bottom-0 z-30 md:hidden">
            <SelectedZonePanel mobile />
          </div>
        )}

        <GestureHint />
        <HelpPanel />
      </div>

      <LoadingScreen />
      <LiveController />
    </main>
  );
}
