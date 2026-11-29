"use client";

import { ArrowLeft, Building, ChevronDown, Clock, Droplets, Gauge, RadioTower, Thermometer, Wind, X } from "lucide-react";
import { CITY_REGIONS } from "@/data/city-regions";
import { LANDMARK_BY_ID } from "@/data/landmarks";
import { getAqiBand } from "@/lib/aqi";
import { BUILDING_KINDS, getCityModel } from "@/lib/city-generator";
import { REGION_LABEL, SOURCE_COLOR, SOURCE_LABEL, compass, formatScenarioTime } from "@/lib/formatting";
import { ageLabel, cleanestHour, istClock } from "@/lib/live-data/readings";
import { PRESET_BY_ID } from "@/lib/simulation-engine";
import { useDataView, useSelectedZoneId, useSimStore } from "@/store/simulation-store";
import type { SourceCategory, ZoneReading } from "@/types/air-quality";
import { SOURCE_ICON } from "../ui/source-icons";
import { AqiBadge, AqiGauge, AqiScale, AqiValue } from "../ui/Aqi";
import { WindArrow } from "./EnvironmentMenu";
import { ZoneTrendChart } from "./TrendChart";
import { flyToRegion, selectZone } from "./actions";

function Metric({ icon: Icon, label, value, unit }: { icon: typeof Gauge; label: string; value: React.ReactNode; unit?: string }) {
  return (
    <div className="rounded-[10px] border border-[var(--line)] px-2.5 py-2">
      <div className="flex items-center gap-1.5 text-[10px] font-medium text-[var(--muted)]">
        <Icon size={12} />
        {label}
      </div>
      <div className="mt-1 flex items-baseline gap-1">
        <span className="text-[16px] font-semibold text-[var(--ink)]">{value}</span>
        {unit && <span className="text-[10.5px] text-[var(--muted)]">{unit}</span>}
      </div>
    </div>
  );
}

export function SourceChips({ sources }: { sources: SourceCategory[] }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {sources.map((c) => {
        const Icon = SOURCE_ICON[c];
        return (
          <span key={c} className="aq-chip">
            <Icon size={12} style={{ color: SOURCE_COLOR[c] }} />
            {SOURCE_LABEL[c]}
          </span>
        );
      })}
    </div>
  );
}

/** Live mode: which stations measured this zone (or that it is modelled), and how old the value is. */
function LiveProvenance({ zone }: { zone: ZoneReading }) {
  const live = zone.live!;
  const snapshot = useSimStore((s) => s.live);
  const measured = live.kind === "measured";
  const forecast = live.kind === "forecast";
  const recorded = !forecast && snapshot !== null && live.observedAt < snapshot.generatedAt && live.stations.length === 0 && measured;
  const badge = forecast ? "FORECAST" : measured ? "MEASURED" : "MODELLED · CAMS";
  return (
    <div className="space-y-2 border-t border-[var(--line)] pt-2.5 text-[10.5px] text-[var(--muted)]">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className={`aq-badge ${measured ? "bg-[rgba(47,158,68,0.14)] text-[#2f9e44]" : forecast ? "bg-[var(--accent-soft)] text-[var(--accent-strong)]" : "bg-[var(--amber-soft)] text-[var(--amber)]"}`}>
          {badge}
        </span>
        <span className="aq-num">
          {forecast ? `For ${istClock(live.observedAt)} IST` : `${recorded ? "Recorded" : "Observed"} ${istClock(live.observedAt)} IST · ${ageLabel(live.observedAt)}`}
        </span>
      </div>
      {forecast ? (
        <p>CAMS atmospheric-model forecast for this hour, scaled to this zone&apos;s latest station reading.</p>
      ) : recorded ? (
        <p>Value recorded by the AEROSCOPE pipeline from CPCB / DPCC stations near this zone.</p>
      ) : measured ? (
        <ul className="space-y-1" aria-label="Contributing monitoring stations">
          {live.stations.map((st) => (
            <li key={st.id} className="flex items-center gap-1.5">
              <RadioTower size={11} className="shrink-0 text-[#2f9e44]" aria-hidden />
              <span className="min-w-0 flex-1 truncate text-[var(--ink-2)]" title={st.name}>
                {st.name}
              </span>
              <span className="aq-num shrink-0">{st.distanceKm} km</span>
              <span className="aq-num w-9 shrink-0 text-right">{Math.round(st.weight * 100)}%</span>
            </li>
          ))}
        </ul>
      ) : (
        <p>No reference station within 6 km reported in the last 3 hours, so this value is the CAMS atmospheric model for this area — an estimate, not a measurement.</p>
      )}
      {snapshot && (
        <p className="text-[var(--faint)]">
          Sources: {snapshot.sources.filter((s) => s.ok).map((s) => s.attribution).join(" · ")}
        </p>
      )}
    </div>
  );
}

/** "Leave later" advice from the zone's bias-corrected CAMS forecast. */
function CleanestTime({ zoneId }: { zoneId: string }) {
  const snapshot = useSimStore((s) => s.live);
  const best = snapshot ? cleanestHour(snapshot, zoneId, 12) : null;
  if (!best || best.nowAqi - best.aqi < 15) return null;
  const pct = Math.round(((best.nowAqi - best.aqi) / best.nowAqi) * 100);
  return (
    <div className="flex items-start gap-2 rounded-[10px] border border-[var(--line)] p-2.5 text-[11.5px] text-[var(--ink-2)]">
      <Clock size={14} className="mt-0.5 shrink-0 text-[var(--accent)]" aria-hidden />
      <span>
        Cleanest in the next 12 h: <span className="aq-num font-semibold">{istClock(best.time)}</span> (AQI{" "}
        <span className="aq-num font-semibold">{best.aqi}</span>, {pct}% lower than now). <span className="text-[var(--muted)]">Forecast — CAMS model scaled to current readings.</span>
      </span>
    </div>
  );
}

/** The nearest station's gas readings: real evidence of what is burning nearby. */
function StationMix({ zone }: { zone: ZoneReading }) {
  const snapshot = useSimStore((s) => s.live);
  const id = zone.live?.stations[0]?.id;
  const st = id ? snapshot?.stations.find((s) => s.id === id) : undefined;
  const gases = st?.subIndex;
  if (!st || !gases || Object.keys(gases).length === 0) return null;
  const rows: { key: keyof typeof gases; label: string; hint: string }[] = [
    { key: "no2", label: "NO₂", hint: "vehicle exhaust" },
    { key: "co", label: "CO", hint: "incomplete combustion, traffic" },
    { key: "so2", label: "SO₂", hint: "coal / diesel / industry" },
    { key: "o3", label: "O₃", hint: "sunlight + traffic gases" },
  ];
  return (
    <div>
      <div className="aq-eyebrow mb-1.5">Pollutant mix at {st.name.replace(/,?\s*Delhi.*$/i, "")}</div>
      <div className="space-y-1">
        {rows
          .filter((r) => gases[r.key] !== undefined)
          .map((r) => {
            const v = gases[r.key]!;
            return (
              <div key={r.key} className="flex items-center gap-2 text-[11px]">
                <span className="w-8 font-semibold text-[var(--ink-2)]">{r.label}</span>
                <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--hover)]">
                  <span className="block h-full rounded-full" style={{ width: `${Math.min(100, (v / 300) * 100)}%`, background: getAqiBand(v).color }} />
                </span>
                <span className="aq-num w-7 text-right font-semibold">{v}</span>
                <span className="hidden w-[150px] truncate text-[10px] text-[var(--faint)] lg:inline">{r.hint}</span>
              </div>
            );
          })}
      </div>
      <p className="mt-1 text-[10px] text-[var(--faint)]">CPCB sub-indices (0–500) from the station&apos;s latest CPCB update.</p>
    </div>
  );
}

function ProvenanceFooter({ zone }: { zone: ZoneReading }) {
  const view = useDataView();
  const preset = useSimStore((s) => s.preset);
  if (zone.live) return <LiveProvenance zone={zone} />;
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-[var(--line)] pt-2.5 text-[10.5px] text-[var(--muted)]">
      <span className="aq-badge bg-[var(--amber-soft)] text-[var(--amber)]">{view === "whatif" ? "WHAT-IF · SIMULATED" : "OFFLINE · SIMULATED"}</span>
      <span>
        {view === "whatif"
          ? `${PRESET_BY_ID[preset].label} at ${formatScenarioTime(zone.timestamp)} IST — a simulation, not a measurement.`
          : `Live sources are unreachable; showing the simulator (${formatScenarioTime(zone.timestamp)} IST).`}
      </span>
    </div>
  );
}

function ZoneDetail({ zone }: { zone: ZoneReading }) {
  const trend = useSimStore((s) => s.trend);
  const trendIndex = useSimStore((s) => s.trendIndex);
  const isLive = zone.live !== undefined;
  const band = getAqiBand(zone.aqi);
  return (
    <div className="flex flex-col gap-3.5">
      <div className="flex items-center gap-4">
        <AqiGauge aqi={zone.aqi} />
        <div className="min-w-0 flex-1 space-y-2">
          <AqiBadge aqi={zone.aqi} />
          <p className="text-[11.5px] leading-snug text-[var(--ink-2)]">{band.advice}</p>
          <p className="text-[10.5px] text-[var(--muted)]">Dominant pollutant: {zone.dominant}</p>
        </div>
      </div>
      <AqiScale aqi={zone.aqi} />
      <div className="grid grid-cols-2 gap-2">
        <Metric icon={Droplets} label="PM2.5" value={<span className="aq-num">{zone.pm25}</span>} unit="µg/m³" />
        <Metric icon={Gauge} label="PM10" value={<span className="aq-num">{zone.pm10}</span>} unit="µg/m³" />
        <Metric icon={Thermometer} label="Temperature" value={<span className="aq-num">{zone.temperature}</span>} unit="°C" />
        <Metric
          icon={Wind}
          label="Wind"
          value={
            <span className="inline-flex items-center gap-1.5">
              <WindArrow from={zone.windFrom} size={13} />
              <span className="aq-num">{zone.windSpeed}</span>
            </span>
          }
          unit={`m/s ${compass(zone.windFrom)}`}
        />
      </div>
      {isLive && <CleanestTime zoneId={zone.id} />}
      {isLive && <StationMix zone={zone} />}
      <div>
        <div className="mb-1 flex items-center justify-between">
          <span className="aq-eyebrow">{isLive ? "Recorded · now · forecast" : "What-if · simulated day"}</span>
          <span className="text-[10px] text-[var(--faint)]">{isLive ? "every 3 h" : ""}</span>
        </div>
        <ZoneTrendChart trend={trend} zoneId={zone.id} currentIndex={trendIndex} />
      </div>
      <ProvenanceFooter zone={zone} />
    </div>
  );
}

/** Satellite fire detections (NASA FIRMS): crop-residue burning upwind and fires near the city. */
function FireSummaryCard() {
  const fires = useSimStore((s) => s.live?.fires ?? null);
  const weather = useSimStore((s) => s.live?.weather ?? null);
  if (!fires) return null;
  // North-westerly winds (270°–360°) carry Punjab / Haryana smoke towards Delhi.
  const fromNw = weather ? weather.windFrom >= 270 || weather.windFrom <= 10 : false;
  return (
    <div className="rounded-[10px] border border-[var(--line)] p-2.5 text-[11.5px] text-[var(--ink-2)]">
      <div className="aq-eyebrow mb-1.5">Fires seen by satellite · last {fires.windowHours} h</div>
      <div className="flex items-baseline gap-4">
        <span>
          <span className="aq-num text-[20px] font-semibold text-[var(--ink)]">{fires.regionCount}</span> <span className="text-[var(--muted)]">{fires.regionLabel}</span>
        </span>
        <span>
          <span className="aq-num text-[20px] font-semibold text-[var(--ink)]">{fires.nearCityCount}</span> <span className="text-[var(--muted)]">within 50 km</span>
        </span>
      </div>
      {weather && (
        <p className="mt-1 text-[10.5px] text-[var(--muted)]">
          Wind from {Math.round(weather.windFrom)}° at {weather.windSpeed} m/s{fromNw ? " — blowing from the crop-burning belt towards Delhi." : "."}
        </p>
      )}
      <p className="mt-1 text-[10px] text-[var(--faint)]">NASA FIRMS (VIIRS 375 m) thermal detections; evidence of burning, not its share of Delhi&apos;s PM2.5.</p>
    </div>
  );
}

function CityOverview() {
  const summary = useSimStore((s) => s.summary);
  const readings = useSimStore((s) => s.readings);
  const dataMode = useSimStore((s) => s.dataMode);
  const live = useSimStore((s) => s.live);
  const ranked = [...readings].sort((a, b) => b.aqi - a.aqi);
  const top = ranked.slice(0, 5);
  const best = ranked[ranked.length - 1];
  return (
    <div className="flex flex-col gap-4">
      <div>
        <div className="aq-eyebrow mb-2">Most polluted zones</div>
        <div className="flex flex-col gap-0.5">
          {top.map((z) => (
            <button key={z.id} type="button" className="aq-row !py-1.5" onClick={() => selectZone(z.id)}>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[12px] font-medium">{z.name}</span>
                <span className="mt-1 block h-1 overflow-hidden rounded-full bg-[var(--hover)]">
                  <span className="block h-full rounded-full" style={{ width: `${(z.aqi / 500) * 100}%`, background: getAqiBand(z.aqi).color }} />
                </span>
              </span>
              <span className="aq-num w-8 text-right text-[12.5px] font-semibold">{z.aqi}</span>
              <AqiBadge aqi={z.aqi} compact />
            </button>
          ))}
        </div>
        {best && (
          <button type="button" className="aq-row mt-1 !py-1.5 text-[11.5px] text-[var(--muted)]" onClick={() => selectZone(best.id)}>
            <span className="flex-1">
              Cleanest: <span className="font-medium text-[var(--ink)]">{best.name}</span>
            </span>
            <AqiValue aqi={best.aqi} />
          </button>
        )}
      </div>
      <div>
        <div className="aq-eyebrow mb-2">Regions · simple mean</div>
        <div className="flex flex-col gap-0.5">
          {summary.regionAverages.map((r) => (
            <button key={r.region} type="button" className="aq-row !py-1.5" onClick={() => flyToRegion(r.region)}>
              <span className="flex-1 text-[12px] font-medium">{CITY_REGIONS.find((x) => x.id === r.region)?.name}</span>
              <span className="text-[10.5px] text-[var(--faint)]">{r.zoneCount} zones</span>
              <AqiValue aqi={r.avgAqi} />
            </button>
          ))}
        </div>
      </div>
      {dataMode === "live" && live ? (
        <>
          <FireSummaryCard />
          <p className="rounded-[10px] border border-[var(--line)] p-2.5 text-[11px] leading-relaxed text-[var(--muted)]">
            <span className="font-medium text-[var(--ink-2)]">Live air quality.</span>{" "}
            {live.measuredZones === live.zones.length
              ? `Every zone is measured by nearby CPCB / DPCC reference stations (${live.stations.length} stations).`
              : `${live.measuredZones} of ${live.zones.length} zones are measured by nearby CPCB / DPCC stations; the rest use the CAMS air-quality model.`}{" "}
            Select any zone to see its stations and pollutant mix.
          </p>
        </>
      ) : (
        <p className="rounded-[10px] border border-[var(--line)] p-2.5 text-[11px] leading-relaxed text-[var(--muted)]">
          {live ? (
            <>
              <span className="font-medium text-[var(--ink-2)]">What-if mode.</span> A simulation of how the city responds to weather and time of day — not measurements.
              Switch to LIVE for real readings.
            </>
          ) : (
            <>
              <span className="font-medium text-[var(--ink-2)]">Offline.</span> Live sources are unreachable, so the city shows the What-if simulator. It reconnects automatically.
            </>
          )}
        </p>
      )}
    </div>
  );
}

function useHeader() {
  const selection = useSimStore((s) => s.selection);
  const readings = useSimStore((s) => s.readings);
  const sources = useSimStore((s) => s.sources);
  const zoneId = useSelectedZoneId();
  const zoneCount = useSimStore((s) => s.summary.zoneCount);
  const isLive = useSimStore((s) => s.dataMode === "live" && s.live !== null);
  const zone = readings.find((r) => r.id === zoneId) ?? null;
  if (!selection) return { eyebrow: "City overview", title: `Delhi · ${zoneCount} zones`, sub: isLive ? "Live air quality · schematic city" : "What-if simulation", zone: null, extra: null };
  if (selection.kind === "zone" && zone) return { eyebrow: "Air-quality zone", title: zone.name, sub: REGION_LABEL[zone.region], zone, extra: null };
  if (selection.kind === "landmark") {
    const l = LANDMARK_BY_ID[selection.id];
    return {
      eyebrow: "Landmark",
      title: l?.name ?? "Landmark",
      sub: `${REGION_LABEL[l.region]} · in ${zone?.name ?? "—"}`,
      zone,
      extra: <p className="text-[12px] leading-relaxed text-[var(--ink-2)]">{l?.description}</p>,
    };
  }
  if (selection.kind === "source") {
    const s = sources.find((x) => x.id === selection.id);
    if (s) {
      const Icon = SOURCE_ICON[s.category];
      return {
        eyebrow: "Emission source",
        title: s.name,
        sub: `${SOURCE_LABEL[s.category]} · in ${zone?.name ?? "—"}`,
        zone,
        extra: (
          <div className="space-y-2.5 rounded-[10px] border border-[var(--line)] p-2.5">
            <div className="flex items-center gap-2">
              <span className="grid h-7 w-7 place-items-center rounded-[8px]" style={{ background: `${SOURCE_COLOR[s.category]}1f`, color: SOURCE_COLOR[s.category] }}>
                <Icon size={15} />
              </span>
              <div className="flex-1">
                <div className="text-[12px] font-semibold">{SOURCE_LABEL[s.category]}</div>
                <div className="text-[11px] text-[var(--muted)]">{s.note}</div>
              </div>
            </div>
            <div>
              <div className="flex justify-between text-[10.5px] text-[var(--muted)]">
                <span>{s.live ? "Live signal" : "No live signal"}</span>
                <span className="aq-num font-semibold text-[var(--ink)]">{s.live ? `${Math.round(s.activity * 100)}%` : "—"}</span>
              </div>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-[var(--hover)]">
                <div className="h-full rounded-full bg-[var(--accent)]" style={{ width: `${s.live ? s.activity * 100 : 0}%`, transition: "width 0.5s ease" }} />
              </div>
              <p className="mt-1 text-[10.5px] text-[var(--muted)]">{s.basis}</p>
            </div>
          </div>
        ),
      };
    }
  }
  if (selection.kind === "building") {
    const b = getCityModel().buildings;
    const floors = Math.max(1, Math.round(b.h[selection.id] / 0.62));
    return {
      eyebrow: "Building",
      title: BUILDING_KINDS[b.kind[selection.id]],
      sub: `${REGION_LABEL[b.region[selection.id]]} · in ${zone?.name ?? "—"}`,
      zone,
      extra: (
        <div className="flex items-center gap-2 rounded-[10px] border border-[var(--line)] p-2.5 text-[12px] text-[var(--ink-2)]">
          <Building size={14} className="text-[var(--muted)]" />
          <span>
            Approx. {floors} floor{floors > 1 ? "s" : ""} · procedurally generated — readings below are for the surrounding zone.
          </span>
        </div>
      ),
    };
  }
  return { eyebrow: "City overview", title: "Delhi", sub: "", zone: null, extra: null };
}

export function SelectedZonePanel({ mobile = false }: { mobile?: boolean }) {
  const select = useSimStore((s) => s.select);
  const resetView = useSimStore((s) => s.resetView);
  const selection = useSimStore((s) => s.selection);
  const header = useHeader();
  return (
    <section
      className={`aq-panel pointer-events-auto flex flex-col overflow-hidden ${mobile ? "max-h-[58dvh] rounded-b-none" : "max-h-full"}`}
      aria-label={header.eyebrow}
    >
      {mobile && (
        <button type="button" className="mx-auto mt-1.5 h-1 w-10 rounded-full bg-[var(--line-strong)]" aria-label="Close details" onClick={() => select(null)} />
      )}
      <div className="flex items-start gap-2 px-4 pb-3 pt-3.5">
        <div className="min-w-0 flex-1">
          <div className="aq-eyebrow mb-1.5">{header.eyebrow}</div>
          <h2 className="truncate text-[17px] font-semibold leading-tight tracking-tight">{header.title}</h2>
          {header.sub && <div className="mt-0.5 truncate text-[11.5px] text-[var(--muted)]">{header.sub}</div>}
        </div>
        {selection && (
          <>
            <button type="button" className="aq-icon-btn" title="Back to city overview" aria-label="Back to city overview" onClick={resetView}>
              <ArrowLeft size={15} />
            </button>
            <button type="button" className="aq-icon-btn" title="Deselect (Esc)" aria-label="Deselect" onClick={() => select(null)}>
              {mobile ? <ChevronDown size={16} /> : <X size={15} />}
            </button>
          </>
        )}
      </div>
      <div className="aq-scroll flex-1 space-y-3.5 px-4 pb-4">
        {header.extra}
        {header.zone ? (
          <>
            {selection?.kind !== "zone" && (
              <button type="button" className="aq-row !px-0 !py-0 text-[11px] font-medium text-[var(--accent)] hover:!bg-transparent" onClick={() => selectZone(header.zone!.id)}>
                Zone · {header.zone.name} →
              </button>
            )}
            <ZoneDetail zone={header.zone} />
          </>
        ) : (
          <CityOverview />
        )}
      </div>
    </section>
  );
}
