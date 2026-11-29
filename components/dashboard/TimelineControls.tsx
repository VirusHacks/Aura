"use client";

import { useEffect } from "react";
import { Pause, Play, RadioTower, RotateCcw } from "lucide-react";
import { ageLabel, istClock } from "@/lib/live-data/readings";
import type { TimelinePoint } from "@/lib/live-data/timeline";
import { PRESET_BY_ID, TIME_STEPS } from "@/lib/simulation-engine";
import { useDataView, useSimStore } from "@/store/simulation-store";

const STEP_MS = 1800;

const KIND_TEXT: Record<TimelinePoint["kind"], string> = { recorded: "Recorded", now: "Live now", forecast: "Forecast" };
const KIND_COLOR: Record<TimelinePoint["kind"], string> = { recorded: "#5f6b7a", now: "#2f9e44", forecast: "var(--accent)" };

function usePlayback() {
  const playing = useSimStore((s) => s.playing);
  const stepTime = useSimStore((s) => s.stepTime);
  useEffect(() => {
    if (!playing) return;
    const id = setInterval(stepTime, STEP_MS);
    return () => clearInterval(id);
  }, [playing, stepTime]);
}

/** LIVE (default) / WHAT-IF (scenario simulator) switch. */
function ModeSwitch() {
  const view = useDataView();
  const hasLive = useSimStore((s) => s.live !== null);
  const setDataMode = useSimStore((s) => s.setDataMode);
  const setPlaying = useSimStore((s) => s.setPlaying);
  const btn = (active: boolean) =>
    `rounded-md px-2.5 py-1 text-[11px] font-semibold tracking-[0.04em] transition-colors ${active ? "bg-[var(--panel-strong,#fff)] text-[var(--ink)] shadow-sm" : "text-[var(--muted)] hover:text-[var(--ink-2)]"}`;
  const go = (mode: "live" | "scenario") => {
    setPlaying(false);
    setDataMode(mode);
  };
  return (
    <div className="flex shrink-0 rounded-lg bg-[var(--chip,rgba(0,0,0,0.06))] p-0.5" role="radiogroup" aria-label="Data mode">
      <button type="button" role="radio" aria-checked={view === "live"} disabled={!hasLive} title="Live data from CPCB / DPCC stations" className={`${btn(view === "live")} disabled:opacity-40`} onClick={() => go("live")}>
        <span className="inline-flex items-center gap-1">
          <span className={`inline-block h-1.5 w-1.5 rounded-full ${hasLive ? "bg-[#2f9e44]" : "bg-[var(--faint)]"}`} aria-hidden />
          LIVE
        </span>
      </button>
      <button type="button" role="radio" aria-checked={view !== "live"} title="What-if: simulate how the city responds to weather and time of day (not measurements)" className={btn(view !== "live")} onClick={() => go("scenario")}>
        WHAT-IF
      </button>
    </div>
  );
}

/** Real timeline: what was recorded (last 24 h), now, and the next 24 h of forecast. */
function LiveTimeline() {
  usePlayback();
  const live = useSimStore((s) => s.live)!;
  const timeline = useSimStore((s) => s.timeline)!;
  const selected = useSimStore((s) => s.timelineIndex);
  const playing = useSimStore((s) => s.playing);
  const setPlaying = useSimStore((s) => s.setPlaying);
  const setTimelineIndex = useSimStore((s) => s.setTimelineIndex);
  const idx = selected ?? timeline.nowIndex;
  const point = timeline.points[idx];
  const last = timeline.points.length - 1;
  const pct = (i: number) => (last > 0 ? (i / last) * 100 : 0);
  const nowPct = pct(timeline.nowIndex);
  const stationCount = live.stations.length;
  const okSources = live.sources.filter((s) => s.ok);
  // Tick labels every 6 h around now, plus now itself.
  const ticks = timeline.points.map((p, i) => ({ p, i })).filter(({ i }) => (i - timeline.nowIndex) % 6 === 0);

  return (
    <section className="aq-panel pointer-events-auto flex items-center gap-2 px-2.5 py-2" aria-label="Air-quality timeline">
      <ModeSwitch />
      <button type="button" className="aq-icon-btn is-active !h-8 !w-8 shrink-0" aria-label={playing ? "Pause" : "Play through the timeline"} onClick={() => setPlaying(!playing)}>
        {playing ? <Pause size={15} fill="currentColor" /> : <Play size={15} fill="currentColor" />}
      </button>
      <button
        type="button"
        className="aq-icon-btn !h-8 !w-8 shrink-0"
        aria-label="Back to now"
        title="Back to now"
        onClick={() => {
          setPlaying(false);
          setTimelineIndex(null);
        }}
      >
        <RadioTower size={14} className={point.kind === "now" ? "text-[#2f9e44]" : ""} />
      </button>
      <div className="flex w-[92px] shrink-0 flex-col leading-none">
        <span className="aq-num text-[15px] font-semibold text-[var(--ink)]">{point.kind === "now" ? istClock(point.time) : point.label}</span>
        <span className="mt-1 text-[10px] font-semibold uppercase tracking-[0.06em]" style={{ color: KIND_COLOR[point.kind] }}>
          {KIND_TEXT[point.kind]}
        </span>
      </div>
      <div className="min-w-0 flex-1 px-1">
        <div className="relative">
          {/* Track: recorded (grey) · now · forecast (accent) */}
          <div className="pointer-events-none absolute left-0 right-0 top-1/2 h-[3px] -translate-y-1/2 overflow-hidden rounded-full bg-[var(--hover)]" aria-hidden>
            <div className="absolute inset-y-0 left-0 bg-[#5f6b7a]/40" style={{ width: `${nowPct}%` }} />
            <div className="absolute inset-y-0 bg-[var(--accent)]/45" style={{ left: `${nowPct}%`, right: 0 }} />
          </div>
          <div className="pointer-events-none absolute top-1/2 h-3 w-[2px] -translate-y-1/2 rounded bg-[#2f9e44]" style={{ left: `${nowPct}%` }} aria-hidden />
          <input
            type="range"
            min={0}
            max={last}
            step={1}
            value={idx}
            onChange={(e) => {
              setPlaying(false);
              const i = Number(e.target.value);
              setTimelineIndex(i === timeline.nowIndex ? null : i);
            }}
            className="aq-range relative"
            style={{ ["--fill" as string]: `${pct(idx)}%`, background: "transparent" }}
            aria-label="Time"
            aria-valuetext={`${KIND_TEXT[point.kind]} ${point.kind === "now" ? istClock(point.time) : point.label}`}
          />
        </div>
        <div className="relative mt-0.5 hidden h-3 sm:block">
          {ticks.map(({ p, i }) => (
            <button
              key={p.time}
              type="button"
              onClick={() => setTimelineIndex(i === timeline.nowIndex ? null : i)}
              className={`aq-num absolute -translate-x-1/2 text-[9.5px] ${i === idx ? "font-semibold text-[var(--accent-strong)]" : "text-[var(--faint)] hover:text-[var(--ink-2)]"}`}
              style={{ left: `${pct(i)}%` }}
            >
              {p.kind === "now" ? "Now" : p.label}
            </button>
          ))}
        </div>
      </div>
      <div className="hidden shrink-0 flex-col items-end gap-1 text-right sm:flex">
        <span
          className="aq-badge bg-[rgba(47,158,68,0.14)] text-[9.5px] tracking-[0.08em] text-[#2f9e44]"
          title={okSources.map((s) => s.attribution).join(" · ")}
        >
          {live.measuredZones}/{live.zones.length} ZONES MEASURED
        </span>
        <span className="text-[10px] text-[var(--muted)]">
          {stationCount} CPCB/DPCC stations · updated {ageLabel(live.generatedAt)}
        </span>
      </div>
    </section>
  );
}

/** What-if simulator (viewer's choice) or the offline fallback: the sample day, clearly marked. */
function ScenarioTimeline() {
  usePlayback();
  const timeIndex = useSimStore((s) => s.timeIndex);
  const playing = useSimStore((s) => s.playing);
  const setPlaying = useSimStore((s) => s.setPlaying);
  const setTimeIndex = useSimStore((s) => s.setTimeIndex);
  const resetTimeline = useSimStore((s) => s.resetTimeline);
  const liveStatus = useSimStore((s) => s.liveStatus);
  const liveMessage = useSimStore((s) => s.liveMessage);
  const preset = useSimStore((s) => s.preset);
  const view = useDataView();
  const step = TIME_STEPS[timeIndex];
  const fill = `${(timeIndex / (TIME_STEPS.length - 1)) * 100}%`;
  return (
    <section className="aq-panel pointer-events-auto flex items-center gap-2 px-2.5 py-2" aria-label={view === "whatif" ? "What-if timeline" : "Sample-data timeline"}>
      <ModeSwitch />
      <button type="button" className="aq-icon-btn is-active !h-8 !w-8 shrink-0" aria-label={playing ? "Pause" : "Play"} onClick={() => setPlaying(!playing)}>
        {playing ? <Pause size={15} fill="currentColor" /> : <Play size={15} fill="currentColor" />}
      </button>
      <button type="button" className="aq-icon-btn !h-8 !w-8 shrink-0" aria-label="Reset timeline" onClick={resetTimeline}>
        <RotateCcw size={14} />
      </button>
      <div className="flex w-[64px] shrink-0 flex-col leading-none">
        <span className="aq-num text-[15px] font-semibold text-[var(--ink)]">{step.label}</span>
        <span className="mt-1 text-[10px] text-[var(--muted)]">{step.period}</span>
      </div>
      <div className="min-w-0 flex-1 px-1">
        <input
          type="range"
          min={0}
          max={TIME_STEPS.length - 1}
          step={1}
          value={timeIndex}
          onChange={(e) => setTimeIndex(Number(e.target.value))}
          className="aq-range"
          style={{ ["--fill" as string]: fill }}
          aria-label="Sample time of day"
        />
      </div>
      <div className="hidden shrink-0 flex-col items-end gap-1 sm:flex">
        <span className="aq-badge bg-[var(--amber-soft)] text-[9.5px] tracking-[0.08em] text-[var(--amber)]">
          {view === "whatif" ? "WHAT-IF · SIMULATED" : liveStatus === "loading" ? "CONNECTING TO LIVE DATA…" : "OFFLINE · SIMULATED"}
        </span>
        <span className="max-w-[220px] truncate text-[10px] text-[var(--muted)]" title={liveMessage ?? undefined}>
          {view === "whatif" ? `${PRESET_BY_ID[preset].label} · change it in Weather` : liveStatus === "loading" ? "Fetching CPCB stations" : "Live sources unreachable"}
        </span>
      </div>
    </section>
  );
}

export function TimelineControls() {
  const isLive = useSimStore((s) => s.dataMode === "live" && s.live !== null && s.timeline !== null);
  return isLive ? <LiveTimeline /> : <ScenarioTimeline />;
}
