"use client";

/**
 * State for the Mumbai map. Separate from the Delhi simulation store: the two
 * cities share UI styles and the live-data library, never state, so a Delhi
 * reading cannot leak into Mumbai.
 */
import { create } from "zustand";
import { MUMBAI_ZONES } from "@/data/mumbai-zones";
import { cityKpis, demoZones, zonesFromHistory, zonesFromSnapshot, type AirMetric, type CityKpis, type ZoneAir } from "@/lib/cities/mumbai-air";
import type { LiveHistoryPoint, LiveSnapshot } from "@/types/live";

export type MumbaiMode = "live" | "history" | "demo";
export type MumbaiLighting = "auto" | "day" | "sunset" | "night";
export type MumbaiLayer =
  | "heatmap"
  | "boundaries"
  | "labels"
  | "stations"
  | "fires"
  | "wind"
  | "traffic"
  | "rail"
  | "maritime"
  | "green"
  | "buildings"
  | "weather";

export const LAYER_INFO: Record<MumbaiLayer, { label: string; note?: string }> = {
  heatmap: { label: "Pollution heatmap" },
  boundaries: { label: "Zone boundaries" },
  labels: { label: "Labels" },
  stations: { label: "Monitoring stations", note: "Live stations only" },
  fires: { label: "Satellite fires", note: "NASA FIRMS" },
  wind: { label: "Wind", note: "Open-Meteo" },
  traffic: { label: "Traffic", note: "Simulated" },
  rail: { label: "Trains & metro", note: "Simulated movement" },
  maritime: { label: "Ships & ferries", note: "Simulated" },
  green: { label: "Green cover & trees" },
  buildings: { label: "Buildings" },
  weather: { label: "Weather effects" },
};

export type MumbaiSelection =
  | { kind: "zone"; id: string }
  | { kind: "landmark"; id: string }
  | { kind: "station"; id: string }
  | { kind: "building"; tile: string; index: number; name: string; heightM: number; levels: number; estimated: boolean; type: string; at: [number, number, number] }
  | null;

export interface CameraView {
  target: [number, number, number];
  distance: number;
  polar?: number;
  azimuth?: number;
}

export type ZoomLevel = "city" | "district" | "neighbourhood" | "street";

const ZONE_IDS = MUMBAI_ZONES.map((z) => z.id);

interface MumbaiState {
  mode: MumbaiMode;
  metric: AirMetric;
  lighting: MumbaiLighting;
  layers: Record<MumbaiLayer, boolean>;
  demoIntensity: number;

  live: LiveSnapshot | null;
  liveStatus: "idle" | "loading" | "ready" | "error";
  liveError: string | null;
  history: LiveHistoryPoint[];
  historyIndex: number;

  /** Derived: per-zone values and KPIs for the current mode. */
  zones: Record<string, ZoneAir>;
  kpis: CityKpis;

  selection: MumbaiSelection;
  hoverZone: string | null;
  cameraRequest: { view: CameraView; nonce: number } | null;
  zoomLevel: ZoomLevel;
  assets: { loaded: number; total: number; ready: boolean; error: string | null };
  bottomTab: "overview" | "zones" | "stations" | "sources" | "method";
  bottomOpen: boolean;
  /** Simulation clock (ms since epoch) driving lights, trains and traffic. */
  clock: number;

  setMode(m: MumbaiMode): void;
  setMetric(m: AirMetric): void;
  setLighting(l: MumbaiLighting): void;
  toggleLayer(l: MumbaiLayer): void;
  setDemoIntensity(v: number): void;
  setLive(s: LiveSnapshot): void;
  setLiveStatus(status: MumbaiState["liveStatus"], error?: string | null): void;
  setHistory(points: LiveHistoryPoint[]): void;
  setHistoryIndex(i: number): void;
  select(s: MumbaiSelection): void;
  setHoverZone(id: string | null): void;
  flyTo(view: CameraView): void;
  setZoomLevel(z: ZoomLevel): void;
  setAssets(a: Partial<MumbaiState["assets"]>): void;
  setBottomTab(t: MumbaiState["bottomTab"]): void;
  setBottomOpen(o: boolean): void;
  tick(now: number): void;
}

function derive(s: Pick<MumbaiState, "mode" | "live" | "history" | "historyIndex" | "demoIntensity">, now: Date) {
  const zones =
    s.mode === "demo"
      ? demoZones(MUMBAI_ZONES, s.demoIntensity, now)
      : s.mode === "history"
        ? zonesFromHistory(s.history[s.historyIndex] ?? null, ZONE_IDS)
        : zonesFromSnapshot(s.live, ZONE_IDS, now);
  return { zones, kpis: cityKpis(zones) };
}

const initial = derive({ mode: "live", live: null, history: [], historyIndex: 0, demoIntensity: 1 }, new Date());

export const useMumbaiStore = create<MumbaiState>()((set, get) => {
  const rederive = (patch: Partial<MumbaiState>) => {
    const next = { ...get(), ...patch };
    set({ ...patch, ...derive(next, new Date()) });
  };
  return {
    mode: "live",
    metric: "aqi",
    lighting: "auto",
    layers: {
      heatmap: true,
      boundaries: true,
      labels: true,
      stations: true,
      fires: true,
      wind: false,
      traffic: true,
      rail: true,
      maritime: true,
      green: true,
      buildings: true,
      weather: true,
    },
    demoIntensity: 1,
    live: null,
    liveStatus: "idle",
    liveError: null,
    history: [],
    historyIndex: 0,
    zones: initial.zones,
    kpis: initial.kpis,
    selection: null,
    hoverZone: null,
    cameraRequest: null,
    zoomLevel: "city",
    assets: { loaded: 0, total: 1, ready: false, error: null },
    bottomTab: "overview",
    bottomOpen: true,
    // 0 until the page mounts, so the prerendered HTML and the first client render agree.
    clock: 0,

    setMode: (mode) => rederive({ mode }),
    setMetric: (metric) => set({ metric }),
    setLighting: (lighting) => set({ lighting }),
    toggleLayer: (l) => set((s) => ({ layers: { ...s.layers, [l]: !s.layers[l] } })),
    setDemoIntensity: (demoIntensity) => rederive({ demoIntensity }),
    setLive: (live) => {
      // Belt and braces: the API is city-scoped, but never accept another city's snapshot.
      if (live.city !== "mumbai") {
        set({ liveStatus: "error", liveError: `Received a ${live.city} snapshot for Mumbai; ignored` });
        return;
      }
      rederive({ live, liveStatus: "ready", liveError: null });
    },
    setLiveStatus: (liveStatus, liveError = null) => set({ liveStatus, liveError }),
    setHistory: (history) => {
      const sorted = [...history].sort((a, b) => a.time.localeCompare(b.time));
      rederive({ history: sorted, historyIndex: Math.max(0, sorted.length - 1) });
    },
    setHistoryIndex: (historyIndex) => rederive({ historyIndex }),
    select: (selection) => set({ selection }),
    setHoverZone: (hoverZone) => set({ hoverZone }),
    flyTo: (view) => set({ cameraRequest: { view, nonce: Math.random() } }),
    setZoomLevel: (zoomLevel) => set({ zoomLevel }),
    setAssets: (a) => set((s) => ({ assets: { ...s.assets, ...a } })),
    setBottomTab: (bottomTab) => set({ bottomTab, bottomOpen: true }),
    setBottomOpen: (bottomOpen) => set({ bottomOpen }),
    tick: (clock) => {
      const s = get();
      // Cached labels depend on the clock; re-derive at most once a minute.
      if (Math.floor(clock / 60_000) !== Math.floor(s.clock / 60_000) && s.mode !== "history") set({ clock, ...derive(s, new Date(clock)) });
      else if (Math.floor(clock / 1000) !== Math.floor(s.clock / 1000)) set({ clock });
    },
  };
});

/** Lighting actually shown: "auto" follows Mumbai time (IST). */
export function resolveMumbaiLighting(mode: MumbaiLighting, clock: number): Exclude<MumbaiLighting, "auto"> {
  if (mode !== "auto") return mode;
  const h = (new Date(clock).getUTCHours() + 5.5 + new Date(clock).getUTCMinutes() / 60) % 24;
  if (h >= 6.5 && h < 17.5) return "day";
  if (h >= 17.5 && h < 19.2) return "sunset";
  if (h >= 5.6 && h < 6.5) return "sunset";
  return "night";
}
