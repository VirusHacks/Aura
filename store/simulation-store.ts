"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { DEMO_DATASET } from "../data/demo-zones";
import { LANDMARK_BY_ID } from "../data/landmarks";
import { POLLUTION_SOURCES } from "../data/pollution-sources";
import { DEFAULT_VIEW, type ZoomLevel } from "../lib/camera-presets";
import {
  computeReadings,
  computeTrend,
  summarize,
  type CitySummary,
  type TrendPoint,
} from "../lib/simulation-engine";
import { istHour, liveReadings, stepForHour } from "../lib/live-data/readings";
import { liveSourceReadings, offlineSourceReadings } from "../lib/live-data/source-signals";
import { type Timeline, buildTimeline, readingsAt, timelineTrend, trendIndexFor } from "../lib/live-data/timeline";
import type { ScenarioPresetId, SourceReading, ZoneDataset, ZoneReading } from "../types/air-quality";
import type { LiveHistoryPoint, LiveSnapshot } from "../types/live";
import type { CameraView, LayerId, LightingMode, Selection } from "../types/scene";

export type DatasetStatus = "bundled" | "loading" | "ready" | "error";
export type BottomTab = "zones" | "sources" | "trends";
/**
 * "live": real-world data (recorded, now, forecast) — the default.
 * "scenario": the What-if simulator (presets × time of day on the bundled
 * baselines). Chosen explicitly by the viewer, or the fallback when no live
 * source can be reached. Always labelled as simulated.
 */
export type DataMode = "live" | "scenario";
export type LiveDataStatus = "idle" | "loading" | "ready" | "error";

export interface CameraRequest {
  view: CameraView;
  nonce: number;
}

interface Derived {
  readings: ZoneReading[];
  sources: SourceReading[];
  summary: CitySummary;
  trend: TrendPoint[];
  /** Live timeline (recorded · now · forecast); null offline. */
  timeline: Timeline | null;
  /** Index in `trend` matching the selected moment (for chart markers). */
  trendIndex: number;
}

export interface SimulationState extends Derived {
  dataset: ZoneDataset;
  datasetStatus: DatasetStatus;
  datasetMessage: string | null;
  dataMode: DataMode;
  live: LiveSnapshot | null;
  liveHistory: LiveHistoryPoint[];
  liveStatus: LiveDataStatus;
  liveMessage: string | null;
  /** Selected point on the live timeline; null = now. */
  timelineIndex: number | null;
  /** Scenario step (offline fallback) and the lighting clock. */
  timeIndex: number;
  playing: boolean;
  preset: ScenarioPresetId;
  lighting: LightingMode;
  layers: Record<LayerId, boolean>;
  selection: Selection | null;
  hoveredZoneId: string | null;
  hoveredLandmarkId: string | null;
  cameraRequest: CameraRequest | null;
  zoomLevel: ZoomLevel;
  reducedMotion: boolean;
  bottomOpen: boolean;
  bottomTab: BottomTab;
  helpOpen: boolean;
  sceneReady: boolean;

  setDataset: (dataset: ZoneDataset, status: DatasetStatus, message?: string | null) => void;
  setDatasetStatus: (status: DatasetStatus, message?: string | null) => void;
  setLiveSnapshot: (snapshot: LiveSnapshot) => void;
  setLiveStatus: (status: LiveDataStatus, message?: string | null) => void;
  setDataMode: (mode: DataMode) => void;
  setLiveHistory: (history: LiveHistoryPoint[]) => void;
  setTimelineIndex: (i: number | null) => void;
  stepTimeline: () => void;
  setTimeIndex: (i: number) => void;
  stepTime: () => void;
  setPlaying: (p: boolean) => void;
  resetTimeline: () => void;
  setPreset: (p: ScenarioPresetId) => void;
  setLighting: (l: LightingMode) => void;
  toggleLayer: (id: LayerId) => void;
  select: (s: Selection | null, view?: CameraView) => void;
  setHoveredZone: (id: string | null) => void;
  setHoveredLandmark: (id: string | null) => void;
  flyTo: (view: CameraView) => void;
  resetView: () => void;
  setZoomLevel: (z: ZoomLevel) => void;
  setReducedMotion: (v: boolean) => void;
  setBottomOpen: (v: boolean) => void;
  setBottomTab: (t: BottomTab) => void;
  setHelpOpen: (v: boolean) => void;
  setSceneReady: (v: boolean) => void;
}

const DEFAULT_LAYERS: Record<LayerId, boolean> = {
  heatmap: true,
  labels: true,
  sources: true,
  plumes: true,
  wind: true,
  traffic: true,
  boundaries: false,
};

type DeriveInput = Pick<SimulationState, "dataset" | "timeIndex" | "preset" | "dataMode" | "live" | "liveHistory" | "timelineIndex">;

function derive({ dataset, timeIndex, preset, dataMode, live, liveHistory, timelineIndex }: DeriveInput): Derived & { timeIndex: number } {
  if (dataMode === "live" && live) {
    const timeline = buildTimeline(live, liveHistory);
    const idx = timelineIndex === null ? timeline.nowIndex : Math.min(timeline.points.length - 1, Math.max(0, timelineIndex));
    const point = timeline.points[idx];
    const base = liveReadings(dataset, live, preset);
    const readings = readingsAt(base, point);
    const { trend, pointIndex } = timelineTrend(timeline, base);
    return {
      readings,
      sources: liveSourceReadings(POLLUTION_SOURCES, live),
      summary: summarize(readings),
      trend: trend.length > 0 ? trend : computeTrend(dataset, preset),
      timeline,
      trendIndex: trendIndexFor(pointIndex, idx),
      // Lighting follows the selected moment's real clock time.
      timeIndex: stepForHour(istHour(point.time)).index,
    };
  }
  const readings = computeReadings(dataset, timeIndex, preset);
  return {
    readings,
    sources: offlineSourceReadings(POLLUTION_SOURCES),
    summary: summarize(readings),
    trend: computeTrend(dataset, preset),
    timeline: null,
    trendIndex: timeIndex,
    timeIndex,
  };
}

const INITIAL_TIME = 3;
const INITIAL_PRESET: ScenarioPresetId = "traffic-haze";

let nonce = 0;

export const useSimStore = create<SimulationState>()(
  persist(
    (set, get) => ({
      dataset: DEMO_DATASET,
      datasetStatus: "bundled",
      datasetMessage: null,
      dataMode: "scenario",
      live: null,
      liveHistory: [],
      liveStatus: "idle",
      liveMessage: null,
      timelineIndex: null,
      playing: false,
      preset: INITIAL_PRESET,
      lighting: "auto",
      layers: DEFAULT_LAYERS,
      selection: null,
      hoveredZoneId: null,
      hoveredLandmarkId: null,
      cameraRequest: null,
      zoomLevel: "far",
      reducedMotion: false,
      bottomOpen: true,
      bottomTab: "zones",
      helpOpen: false,
      sceneReady: false,
      ...derive({ dataset: DEMO_DATASET, timeIndex: INITIAL_TIME, preset: INITIAL_PRESET, dataMode: "scenario", live: null, liveHistory: [], timelineIndex: null }),

      setDataset: (dataset, status, message = null) =>
        set((s) => ({ dataset, datasetStatus: status, datasetMessage: message, ...derive({ ...s, dataset }) })),
      setDatasetStatus: (status, message = null) => set({ datasetStatus: status, datasetMessage: message }),
      // The first snapshot switches the city to Live; later refreshes keep a viewer's What-if choice.
      setLiveSnapshot: (live) =>
        set((s) => {
          const dataMode: DataMode = s.live === null ? "live" : s.dataMode;
          return { live, liveStatus: "ready", liveMessage: null, dataMode, timelineIndex: null, ...derive({ ...s, live, dataMode, timelineIndex: null }) };
        }),
      setLiveStatus: (liveStatus, liveMessage = null) => set({ liveStatus, liveMessage }),
      setDataMode: (dataMode) =>
        set((s) => {
          if (dataMode === "live" && !s.live) return {};
          return { dataMode, timelineIndex: null, playing: false, ...derive({ ...s, dataMode, timelineIndex: null }) };
        }),
      setLiveHistory: (liveHistory) => set((s) => ({ liveHistory, timelineIndex: null, ...derive({ ...s, liveHistory, timelineIndex: null }) })),
      setTimelineIndex: (i) => set((s) => ({ timelineIndex: i, ...derive({ ...s, timelineIndex: i }) })),
      stepTimeline: () => {
        const s = get();
        if (!s.timeline) return;
        const cur = s.timelineIndex ?? s.timeline.nowIndex;
        s.setTimelineIndex((cur + 1) % s.timeline.points.length);
      },
      // Offline fallback only (no live data): steps through the sample day.
      setTimeIndex: (i) => set((s) => derive({ ...s, timeIndex: i })),
      stepTime: () => {
        const s = get();
        if (s.dataMode === "live" && s.timeline) return s.stepTimeline();
        s.setTimeIndex((s.timeIndex + 1) % 8);
      },
      setPlaying: (p) => set({ playing: p }),
      resetTimeline: () =>
        set((s) => ({ playing: false, timelineIndex: null, ...derive({ ...s, timelineIndex: null, timeIndex: INITIAL_TIME }) })),
      setPreset: (p) => set((s) => ({ preset: p, ...derive({ ...s, preset: p }) })),
      setLighting: (l) => set({ lighting: l }),
      toggleLayer: (id) => set((s) => ({ layers: { ...s.layers, [id]: !s.layers[id] } })),
      select: (selection, view) =>
        set(() => ({
          selection,
          ...(view ? { cameraRequest: { view, nonce: ++nonce } } : {}),
        })),
      setHoveredZone: (id) => set({ hoveredZoneId: id }),
      setHoveredLandmark: (id) => set({ hoveredLandmarkId: id }),
      flyTo: (view) => set({ cameraRequest: { view, nonce: ++nonce } }),
      resetView: () => set({ selection: null, cameraRequest: { view: DEFAULT_VIEW, nonce: ++nonce } }),
      setZoomLevel: (z) => set({ zoomLevel: z }),
      setReducedMotion: (v) => set({ reducedMotion: v }),
      setBottomOpen: (v) => set({ bottomOpen: v }),
      setBottomTab: (t) => set({ bottomTab: t, bottomOpen: true }),
      setHelpOpen: (v) => set({ helpOpen: v }),
      setSceneReady: (v) => set({ sceneReady: v }),
    }),
    {
      name: "aeroscope-ui",
      version: 1,
      skipHydration: true,
      partialize: (s) => ({ layers: s.layers, reducedMotion: s.reducedMotion, lighting: s.lighting }),
    },
  ),
);

export function useSelectedZoneId(): string | null {
  return useSimStore((s) => {
    const sel = s.selection;
    if (!sel) return null;
    if (sel.kind === "zone") return sel.id;
    if (sel.kind === "building") return sel.zoneId;
    if (sel.kind === "source") return s.sources.find((x) => x.id === sel.id)?.zoneId ?? null;
    return LANDMARK_BY_ID[sel.id]?.zoneId ?? null;
  });
}

/** True when the city shows real-world (measured / modelled) data rather than a what-if scenario. */
export function useIsLive(): boolean {
  return useSimStore((s) => s.dataMode === "live" && s.live !== null);
}

/** What the city is showing: live data, a viewer-chosen What-if scenario, or the offline fallback. */
export type DataView = "live" | "whatif" | "offline";

export function useDataView(): DataView {
  return useSimStore((s) => (s.dataMode === "live" && s.live !== null ? "live" : s.live !== null ? "whatif" : "offline"));
}
