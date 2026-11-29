"use client";

import { CloudSun, Navigation } from "lucide-react";
import { compass } from "@/lib/formatting";
import { istClock } from "@/lib/live-data/readings";
import { PRESET_BY_ID, SCENARIO_PRESETS, scenarioConditions } from "@/lib/simulation-engine";
import { useDataView } from "@/store/simulation-store";
import { useSimStore } from "@/store/simulation-store";
import { Popover } from "../ui/Popover";

/** Arrow pointing where the wind blows TO (bearing + 180). */
export function WindArrow({ from, size = 14 }: { from: number; size?: number }) {
  return (
    <Navigation
      size={size}
      className="shrink-0 text-[var(--accent)]"
      style={{ transform: `rotate(${from + 180 - 45}deg)`, transition: "transform 0.6s ease" }}
      fill="currentColor"
      aria-hidden
    />
  );
}

/** What-if presets: only shown in What-if mode, always labelled simulated. */
function WhatIfPresets() {
  const preset = useSimStore((s) => s.preset);
  const setPreset = useSimStore((s) => s.setPreset);
  const timeIndex = useSimStore((s) => s.timeIndex);
  const cond = scenarioConditions(timeIndex, preset);
  return (
    <div className="flex flex-col">
      <div className="flex items-center justify-between px-2.5 pb-1.5 pt-2">
        <span className="aq-eyebrow">What-if atmosphere</span>
        <span className="aq-badge bg-[var(--amber-soft)] text-[var(--amber)]">SIMULATED</span>
      </div>
      <div role="radiogroup" aria-label="What-if atmosphere" className="flex flex-col">
        {SCENARIO_PRESETS.map((p) => (
          <button key={p.id} type="button" role="radio" aria-checked={preset === p.id} className="aq-row items-start" onClick={() => setPreset(p.id)}>
            <span className="mt-0.5 grid h-3.5 w-3.5 shrink-0 place-items-center rounded-full border" style={{ borderColor: preset === p.id ? "var(--accent)" : "var(--line-strong)" }}>
              {preset === p.id && <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-medium">{p.label}</span>
              <span className="block text-[11px] leading-snug text-[var(--muted)]">{p.description}</span>
            </span>
          </button>
        ))}
      </div>
      <div className="flex items-center gap-3 px-2.5 py-2 text-[12px]">
        <WindArrow from={cond.windFrom} size={16} />
        <div className="flex-1 text-[11px] text-[var(--muted)]">
          Simulated wind from {compass(cond.windFrom)} · {cond.windSpeed} m/s · haze {(cond.haze * 100).toFixed(0)}%
        </div>
      </div>
      <p className="px-2.5 pb-2 text-[10.5px] leading-snug text-[var(--faint)]">
        What-if applies transparent multipliers (time of day, atmosphere, wind) to sample neighbourhood baselines. Switch back to LIVE for measurements.
      </p>
      <div className="aq-divider my-1.5" />
    </div>
  );
}

export function EnvironmentPanel() {
  const view = useDataView();
  const weather = useSimStore((s) => s.live?.weather ?? null);
  const fires = useSimStore((s) => s.live?.fires ?? null);
  const reducedMotion = useSimStore((s) => s.reducedMotion);
  const setReducedMotion = useSimStore((s) => s.setReducedMotion);
  return (
    <div className="flex flex-col">
      {view !== "live" && <WhatIfPresets />}
      <div className="flex items-center justify-between px-2.5 pb-1.5 pt-2">
        <span className="aq-eyebrow">Weather now · Delhi</span>
        {weather && <span className="aq-num text-[10.5px] text-[var(--faint)]">{istClock(weather.observedAt)} IST</span>}
      </div>
      {weather ? (
        <div className="flex items-center gap-3 px-2.5 py-2 text-[12px]">
          <WindArrow from={weather.windFrom} size={16} />
          <div className="flex-1">
            <div className="font-medium text-[var(--ink)]">
              {Math.round(weather.temperature)}°C · wind from {compass(weather.windFrom)} at {weather.windSpeed} m/s
            </div>
            <div className="text-[11px] text-[var(--muted)]">
              {weather.windSpeed < 1.5 ? "Calm air: pollution stays close to the ground." : weather.windSpeed < 3 ? "Light wind: limited dispersal." : "Steady wind is dispersing pollution."}
            </div>
          </div>
        </div>
      ) : (
        <p className="px-2.5 py-2 text-[12px] text-[var(--muted)]">Live weather unavailable.</p>
      )}
      {fires && (
        <div className="px-2.5 pb-2 text-[12px]">
          <div className="font-medium text-[var(--ink)]">
            {fires.regionCount} fires seen by satellite in {fires.regionLabel}
          </div>
          <div className="text-[11px] text-[var(--muted)]">{fires.nearCityCount} within 50 km of Delhi · last {fires.windowHours} h · NASA FIRMS</div>
        </div>
      )}
      <div className="aq-divider my-1.5" />
      <button type="button" role="menuitemcheckbox" aria-checked={reducedMotion} className="aq-row" onClick={() => setReducedMotion(!reducedMotion)}>
        <span className="min-w-0 flex-1">
          <span className="block font-medium">Reduced motion</span>
          <span className="block text-[11px] text-[var(--muted)]">Slow animation, quicker camera moves</span>
        </span>
        <span className="aq-switch" data-on={reducedMotion} aria-hidden />
      </button>
      <p className="px-2.5 pb-2 pt-1 text-[10.5px] leading-snug text-[var(--faint)]">Weather: Open-Meteo. The wind streams on the map follow this wind.</p>
    </div>
  );
}

export function EnvironmentMenu() {
  const liveWeather = useSimStore((s) => (s.dataMode === "live" ? (s.live?.weather ?? null) : null));
  const preset = useSimStore((s) => s.preset);
  return (
    <Popover
      label="Weather and atmosphere"
      width={340}
      align="right"
      trigger={
        <>
          <CloudSun size={15} />
          <span className="hidden xl:inline">
            {liveWeather ? `${Math.round(liveWeather.temperature)}°C · wind ${liveWeather.windSpeed} m/s` : `What-if: ${PRESET_BY_ID[preset].label}`}
          </span>
        </>
      }
    >
      {() => <EnvironmentPanel />}
    </Popover>
  );
}
