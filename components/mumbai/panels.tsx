"use client";

import { useMemo } from "react";
import { Activity, AlertTriangle, Building2, ChevronDown, ChevronUp, Droplets, Info, Landmark, MapPin, Radio, Wind, X } from "lucide-react";
import { MUMBAI_REGIONS, MUMBAI_ZONE_BY_ID, MUMBAI_ZONES } from "@/data/mumbai-zones";
import { AQI_BANDS, getAqiBand } from "@/lib/aqi";
import { METRIC_LABEL, METRIC_UNIT, PROVENANCE_INFO, metricIndex, metricValue, stationAqi, type Provenance, type ZoneAir } from "@/lib/cities/mumbai-air";
import { MUMBAI } from "@/lib/live-data/city";
import { useMumbaiStore } from "@/store/mumbai-store";
import type { StationObservation } from "@/types/live";
import { flyToZone, useGeoIndex } from "./navigation";

const fmtTime = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString("en-IN", { hour: "2-digit", minute: "2-digit", day: "numeric", month: "short", timeZone: "Asia/Kolkata" }) + " IST" : "—";

export function ProvenanceTag({ p }: { p: Provenance }) {
  const info = PROVENANCE_INFO[p];
  return (
    <span className="aq-tag inline-flex items-center gap-1" style={{ background: `${info.color}1f`, color: info.color, border: `1px solid ${info.color}55` }} title={info.detail}>
      {p}
    </span>
  );
}

function AqiPill({ value }: { value: number | null }) {
  if (value === null) return <span className="aq-tag" style={{ background: "var(--hover)", color: "var(--muted)" }}>NO DATA</span>;
  const b = getAqiBand(value);
  return (
    <span className="aq-badge" style={{ background: b.color, color: b.ink }}>
      {b.category}
    </span>
  );
}

// ── KPIs ─────────────────────────────────────────────────────────────────────
function Card({ icon: Icon, label, children, detail }: { icon: typeof Activity; label: string; children: React.ReactNode; detail: React.ReactNode }) {
  return (
    <div className="aq-panel pointer-events-auto flex min-w-[170px] flex-1 flex-col gap-1.5 px-3.5 py-3 sm:min-w-[200px]">
      <div className="flex items-center gap-1.5">
        <Icon size={13} className="text-[var(--accent)]" />
        <span className="aq-eyebrow">{label}</span>
      </div>
      <div className="flex items-end gap-2">{children}</div>
      <div className="hidden text-[10.5px] leading-snug text-[var(--muted)] sm:block">{detail}</div>
    </div>
  );
}

export function MumbaiKpis() {
  const k = useMumbaiStore((s) => s.kpis);
  const zones = useMumbaiStore((s) => s.zones);
  const mode = useMumbaiStore((s) => s.mode);
  const sorted = useMemo(() => MUMBAI_ZONES.map((z) => ({ z, v: zones[z.id]?.aqi ?? null })).sort((a, b) => (a.v ?? -1) - (b.v ?? -1)), [zones]);
  return (
    <div className="aq-scroll flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none]" role="group" aria-label="Mumbai indicators">
      <Card icon={Activity} label="Zone average AQI" detail={<>Mean of {k.zonesWithData} of {k.zoneCount} zones with data · indicative{mode === "demo" ? " · DEMO" : ""}</>}>
        <span className="text-[28px] font-semibold leading-none tracking-tight">{k.avgAqi ?? "—"}</span>
        <span className="pb-0.5">
          <AqiPill value={k.avgAqi} />
        </span>
      </Card>
      <Card
        icon={AlertTriangle}
        label="High-pollution zones"
        detail={
          <div className="flex h-2 gap-[2px]" aria-label="Zones ordered by AQI">
            {sorted.map(({ z, v }) => (
              <button
                key={z.id}
                type="button"
                title={`${z.name}: ${v ?? "no data"}`}
                aria-label={`${z.name}: ${v === null ? "no data" : `AQI ${v}`}`}
                onClick={() => flyToZone(z.id)}
                className="h-full flex-1 rounded-[2px] transition-transform hover:scale-y-150"
                style={{ background: v === null ? "repeating-linear-gradient(45deg,#9a9a9a 0 2px,#c4c4c4 2px 4px)" : getAqiBand(v).color }}
              />
            ))}
          </div>
        }
      >
        <span className="text-[28px] font-semibold leading-none tracking-tight">{k.zonesWithData ? k.highZones : "—"}</span>
        <span className="pb-1 text-[12px] text-[var(--muted)]">AQI &gt; 200 (Poor+)</span>
      </Card>
      <Card icon={Droplets} label="Average PM2.5" detail={<>µg/m³ · hourly concentration, not the 24 h mean</>}>
        <span className="text-[28px] font-semibold leading-none tracking-tight">{k.avgPm25 ?? "—"}</span>
        <span className="pb-1 text-[12px] text-[var(--muted)]">µg/m³</span>
      </Card>
    </div>
  );
}

// ── Detail panel ─────────────────────────────────────────────────────────────
function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-1.5 border-t border-[var(--line)] pt-3">
      <h3 className="aq-eyebrow">{title}</h3>
      {children}
    </section>
  );
}

function Metric({ label, value, unit, index }: { label: string; value: number | null; unit: string; index: number | null }) {
  return (
    <div className="flex flex-col gap-0.5 rounded-[10px] border border-[var(--line)] px-2.5 py-2">
      <span className="text-[10.5px] font-medium text-[var(--muted)]">{label}</span>
      <span className="flex items-baseline gap-1">
        <span className="aq-num text-[17px] font-semibold">{value ?? "—"}</span>
        <span className="text-[10px] text-[var(--muted)]">{value === null ? "" : unit}</span>
      </span>
      <span className="h-1 rounded-full" style={{ background: index === null ? "var(--line-strong)" : getAqiBand(index).color }} />
    </div>
  );
}

function ZoneDetail({ id }: { id: string }) {
  const z = useMumbaiStore((s) => s.zones[id]) as ZoneAir | undefined;
  const def = MUMBAI_ZONE_BY_ID[id];
  const geo = useGeoIndex()?.zones.find((q) => q.id === id);
  const region = MUMBAI_REGIONS.find((r) => r.id === def?.region);
  if (!def || !z) return null;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-start gap-3">
        <div className="flex h-[64px] w-[64px] shrink-0 flex-col items-center justify-center rounded-[14px]" style={{ background: z.aqi === null ? "repeating-linear-gradient(45deg,#9a9a9a 0 4px,#bdbdbd 4px 8px)" : getAqiBand(z.aqi).color, color: z.aqi === null ? "#fff" : getAqiBand(z.aqi).ink }}>
          <span className="text-[22px] font-bold leading-none">{z.aqi ?? "—"}</span>
          <span className="mt-1 text-[8.5px] font-semibold tracking-[0.12em]">AQI</span>
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="text-[17px] font-semibold leading-tight">{def.name}</h2>
          <p className="text-[11.5px] text-[var(--muted)]">{region?.name}{geo ? ` · ${geo.areaKm2.toFixed(1)} km²` : ""}</p>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <ProvenanceTag p={z.provenance} />
            {z.indicative && z.aqi !== null && <span className="aq-tag" style={{ background: "var(--hover)", color: "var(--ink-2)" }} title="From the latest hourly concentrations; the official Indian AQI uses 24-hour averages.">INDICATIVE</span>}
          </div>
        </div>
      </div>
      <p className="text-[12px] leading-snug text-[var(--ink-2)]">{def.character}</p>
      <div className="grid grid-cols-3 gap-1.5">
        <Metric label="PM2.5" value={metricValue(z, "pm25")} unit="µg/m³" index={metricIndex(z, "pm25")} />
        <Metric label="PM10" value={metricValue(z, "pm10")} unit="µg/m³" index={metricIndex(z, "pm10")} />
        <Metric label="NO₂ (model)" value={metricValue(z, "no2")} unit="µg/m³" index={metricIndex(z, "no2")} />
      </div>
      <Section title="Where this comes from">
        <p className="text-[12px] leading-snug">{z.basis}</p>
        <p className="text-[11px] text-[var(--muted)]">{PROVENANCE_INFO[z.provenance].detail}</p>
        {z.observedAt && <p className="text-[11px] text-[var(--muted)]">Observed {fmtTime(z.observedAt)}</p>}
        {z.stations.length > 0 && (
          <ul className="flex flex-col gap-1">
            {z.stations.map((s) => (
              <li key={s.id} className="flex items-center gap-2 text-[11.5px]">
                <Radio size={12} className="text-[var(--accent)]" />
                <span className="min-w-0 flex-1 truncate">{s.name}</span>
                <span className="text-[var(--muted)]">{s.distanceKm.toFixed(1)} km · {Math.round(s.weight * 100)}%</span>
              </li>
            ))}
          </ul>
        )}
      </Section>
      {z.forecast.length > 1 && (
        <Section title="Next 24 h (CAMS forecast, scaled to this zone)">
          <div className="flex h-10 items-end gap-[2px]">
            {z.forecast.slice(0, 24).map((f) => (
              <span key={f.time} className="flex-1 rounded-t-[2px]" title={`${fmtTime(f.time)}: ${f.aqi}`} style={{ height: `${Math.max(6, Math.min(100, (f.aqi / 300) * 100))}%`, background: getAqiBand(f.aqi).color }} />
            ))}
          </div>
        </Section>
      )}
      <Section title="Source attribution">
        <p className="text-[11.5px] leading-snug text-[var(--muted)]">
          Not estimated. Splitting this zone&apos;s pollution into traffic, construction, industry or sea salt needs a validated source-apportionment model, which this map does not have.
        </p>
      </Section>
    </div>
  );
}

function LandmarkDetail({ id }: { id: string }) {
  const l = useGeoIndex()?.landmarks.find((q) => q.id === id);
  const zone = useMumbaiStore((s) => (l ? s.zones[l.zone] : undefined));
  if (!l) return null;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <Landmark size={18} className="text-[var(--accent)]" />
        <h2 className="text-[17px] font-semibold leading-tight">{l.name}</h2>
      </div>
      <p className="text-[12px] leading-snug text-[var(--ink-2)]">{l.description}</p>
      <p className="text-[11px] text-[var(--muted)]">{l.verified ? `Position from OpenStreetMap (${l.osm})` : "Position from a reference coordinate (not matched in OpenStreetMap)"}</p>
      {zone && (
        <button type="button" className="aq-row" onClick={() => flyToZone(l.zone)}>
          <MapPin size={14} />
          <span className="flex-1 text-left">{MUMBAI_ZONE_BY_ID[l.zone]?.name ?? l.zone}</span>
          <AqiPill value={zone.aqi} />
        </button>
      )}
    </div>
  );
}

function BuildingDetail() {
  const sel = useMumbaiStore((s) => s.selection);
  if (!sel || sel.kind !== "building") return null;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <Building2 size={18} className="text-[var(--accent)]" />
        <h2 className="text-[17px] font-semibold capitalize leading-tight">{sel.name || sel.type}</h2>
      </div>
      <div className="grid grid-cols-2 gap-1.5 text-[12px]">
        <div className="rounded-[10px] border border-[var(--line)] px-2.5 py-2">
          <div className="text-[10.5px] text-[var(--muted)]">Height</div>
          <div className="aq-num text-[16px] font-semibold">{Math.round(sel.heightM)} m</div>
          <div className="text-[10px] text-[var(--muted)]">{sel.estimated ? "Estimated from type and footprint" : sel.levels ? `${sel.levels} floors (OSM)` : "Tagged in OSM"}</div>
        </div>
        <div className="rounded-[10px] border border-[var(--line)] px-2.5 py-2">
          <div className="text-[10.5px] text-[var(--muted)]">Type</div>
          <div className="text-[14px] font-semibold capitalize">{sel.type}</div>
          <div className="text-[10px] text-[var(--muted)]">OpenStreetMap building tag</div>
        </div>
      </div>
      {sel.estimated && <span className="aq-tag self-start" style={{ background: "#c2410c1a", color: "#c2410c" }}>ESTIMATED HEIGHT</span>}
    </div>
  );
}

function StationDetail({ id }: { id: string }) {
  const s = useMumbaiStore((st) => st.live?.stations.find((q) => q.id === id)) as StationObservation | undefined;
  if (!s) return <p className="text-[12px] text-[var(--muted)]">This station is not in the latest snapshot.</p>;
  const aqi = stationAqi(s);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <Radio size={18} className="text-[var(--accent)]" />
        <h2 className="text-[16px] font-semibold leading-tight">{s.name}</h2>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <ProvenanceTag p="OBSERVED" />
        <AqiPill value={aqi} />
        <span className="text-[11px] text-[var(--muted)]">{s.source === "cpcb" ? "CPCB via data.gov.in" : "OpenAQ"}</span>
      </div>
      <div className="grid grid-cols-2 gap-1.5">
        <Metric label="PM2.5" value={s.pm25 === undefined ? null : Math.round(s.pm25)} unit="µg/m³" index={s.pm25 === undefined ? null : metricIndex({ pm25: s.pm25 } as ZoneAir, "pm25")} />
        <Metric label="PM10" value={s.pm10 === undefined ? null : Math.round(s.pm10)} unit="µg/m³" index={s.pm10 === undefined ? null : metricIndex({ pm10: s.pm10 } as ZoneAir, "pm10")} />
      </div>
      <p className="text-[11px] text-[var(--muted)]">Reported {fmtTime(s.observedAt)} · {s.lat.toFixed(4)}, {s.lon.toFixed(4)}</p>
    </div>
  );
}

function CitySummary() {
  const live = useMumbaiStore((s) => s.live);
  const status = useMumbaiStore((s) => s.liveStatus);
  const error = useMumbaiStore((s) => s.liveError);
  const mode = useMumbaiStore((s) => s.mode);
  const kpis = useMumbaiStore((s) => s.kpis);
  const w = live?.weather;
  return (
    <div className="flex flex-col gap-3">
      <div>
        <h2 className="text-[17px] font-semibold">Mumbai</h2>
        <p className="text-[12px] text-[var(--muted)]">{MUMBAI_ZONES.length} zones across the island city and suburbs. Click a zone, building or landmark.</p>
      </div>
      {mode === "demo" && (
        <div className="rounded-[10px] border border-[#c2410c55] bg-[#c2410c14] px-3 py-2 text-[12px] text-[#9a3412]">
          Demo mode: synthetic values for trying the interface. Not measurements.
        </div>
      )}
      <Section title="Data status">
        {status === "loading" && <p className="text-[12px]">Loading the latest snapshot…</p>}
        {status === "error" && <p className="text-[12px] text-[#b91c1c]">Live data unavailable: {error}</p>}
        {live && (
          <>
            <p className="text-[12px]">Snapshot {fmtTime(live.generatedAt)} · {live.pipeline === "aws" ? "AWS pipeline" : "local pipeline"}</p>
            <div className="flex flex-wrap gap-1">
              {(Object.keys(kpis.byProvenance) as Provenance[])
                .filter((p) => kpis.byProvenance[p] > 0)
                .map((p) => (
                  <span key={p} className="inline-flex items-center gap-1 text-[11px]">
                    <ProvenanceTag p={p} />
                    <span className="text-[var(--muted)]">{kpis.byProvenance[p]}</span>
                  </span>
                ))}
            </div>
            {live.stations.length === 0 && (
              <p className="text-[11.5px] leading-snug text-[var(--muted)]">
                No ground stations in this snapshot: station feeds need the OpenAQ / data.gov.in keys. Zones show the CAMS model meanwhile, labelled MODELLED.
              </p>
            )}
          </>
        )}
      </Section>
      {w && (
        <Section title="Weather (Open-Meteo)">
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-[12px]">
            <span>{w.temperature.toFixed(1)} °C</span>
            <span className="inline-flex items-center gap-1">
              <Wind size={12} /> {w.windSpeed.toFixed(1)} m/s from {w.windFrom}°
            </span>
            {w.humidity !== undefined && <span>RH {w.humidity}%</span>}
            {w.precipitation !== undefined && <span>Rain {w.precipitation} mm/h</span>}
          </div>
        </Section>
      )}
    </div>
  );
}

export function MumbaiDetailPanel({ mobile = false }: { mobile?: boolean }) {
  const sel = useMumbaiStore((s) => s.selection);
  const select = useMumbaiStore((s) => s.select);
  return (
    <aside className={`aq-panel pointer-events-auto flex max-h-full flex-col overflow-hidden ${mobile ? "rounded-b-none" : ""}`} aria-label="Details">
      <div className="flex items-center justify-between border-b border-[var(--line)] px-3.5 py-2">
        <span className="aq-eyebrow">{sel ? sel.kind : "City"}</span>
        {sel && (
          <button type="button" className="aq-icon-btn" aria-label="Close details" onClick={() => select(null)}>
            <X size={15} />
          </button>
        )}
      </div>
      <div className="aq-scroll overflow-y-auto px-3.5 py-3">
        {!sel && <CitySummary />}
        {sel?.kind === "zone" && <ZoneDetail id={sel.id} />}
        {sel?.kind === "landmark" && <LandmarkDetail id={sel.id} />}
        {sel?.kind === "building" && <BuildingDetail />}
        {sel?.kind === "station" && <StationDetail id={sel.id} />}
      </div>
    </aside>
  );
}

// ── Bottom tabs ──────────────────────────────────────────────────────────────
const TABS = [
  { id: "overview", label: "Overview" },
  { id: "zones", label: "Zones" },
  { id: "stations", label: "Stations" },
  { id: "sources", label: "Sources" },
  { id: "method", label: "Method" },
] as const;

function ZonesTable() {
  const zones = useMumbaiStore((s) => s.zones);
  const metric = useMumbaiStore((s) => s.metric);
  const rows = MUMBAI_ZONES.map((z) => ({ z, a: zones[z.id] })).sort((x, y) => (metricIndex(y.a, metric) ?? -1) - (metricIndex(x.a, metric) ?? -1));
  return (
    <table className="aq-table">
      <thead>
        <tr>
          <th>Zone</th>
          <th>{METRIC_LABEL[metric]}</th>
          <th>Provenance</th>
          <th className="hidden sm:table-cell">Region</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(({ z, a }) => {
          const v = metricValue(a, metric);
          const idx = metricIndex(a, metric);
          return (
            <tr key={z.id} className="cursor-pointer hover:bg-[var(--hover)]" onClick={() => flyToZone(z.id)}>
              <td>{z.name}</td>
              <td>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-[3px]" style={{ background: idx === null ? "#aaa" : getAqiBand(idx).color }} />
                  <span className="aq-num font-semibold">{v ?? "—"}</span>
                  <span className="text-[10px] text-[var(--muted)]">{v === null ? "" : METRIC_UNIT[metric]}</span>
                </span>
              </td>
              <td>
                <ProvenanceTag p={a.provenance} />
              </td>
              <td className="hidden text-[var(--muted)] sm:table-cell">{MUMBAI_REGIONS.find((r) => r.id === z.region)?.short}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function StationsList() {
  const live = useMumbaiStore((s) => s.live);
  const stations = live?.stations ?? [];
  if (stations.length === 0)
    return (
      <p className="px-1 py-2 text-[12px] leading-snug text-[var(--muted)]">
        No monitoring stations yet. Mumbai stations are discovered from OpenAQ and CPCB (data.gov.in) inside the city box, deduplicated, and shown here once
        OPENAQ_API_KEY / DATA_GOV_IN_API_KEY are set on the server. No station positions are invented.
      </p>
    );
  return (
    <table className="aq-table">
      <thead>
        <tr>
          <th>Station</th>
          <th>AQI</th>
          <th>PM2.5</th>
          <th>PM10</th>
          <th>Source</th>
        </tr>
      </thead>
      <tbody>
        {stations.map((s) => {
          const a = stationAqi(s);
          return (
            <tr key={s.id} className="cursor-pointer hover:bg-[var(--hover)]" onClick={() => useMumbaiStore.getState().select({ kind: "station", id: s.id })}>
              <td className="max-w-[220px] truncate">{s.name}</td>
              <td className="aq-num font-semibold" style={{ color: a === null ? undefined : getAqiBand(a).color }}>{a ?? "—"}</td>
              <td className="aq-num">{s.pm25 === undefined ? "—" : Math.round(s.pm25)}</td>
              <td className="aq-num">{s.pm10 === undefined ? "—" : Math.round(s.pm10)}</td>
              <td className="text-[var(--muted)]">{s.source}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function SourcesList() {
  const live = useMumbaiStore((s) => s.live);
  if (!live) return <p className="px-1 py-2 text-[12px] text-[var(--muted)]">No snapshot loaded.</p>;
  return (
    <ul className="flex flex-col gap-1.5 py-1">
      {live.sources.map((s) => (
        <li key={s.id} className="flex items-start gap-2 text-[12px]">
          <span className="mt-1 h-2 w-2 shrink-0 rounded-full" style={{ background: s.ok ? "#2f9e44" : "#9aa1ab" }} />
          <span className="flex-1">
            <span className="font-medium">{s.label}</span> · {s.ok ? `${s.count} ${s.id === "open-meteo" ? "model points" : "records"}` : s.error}
            <span className="block text-[10.5px] text-[var(--muted)]">{s.attribution}</span>
          </span>
        </li>
      ))}
      {live.fires && (
        <li className="text-[12px] text-[var(--muted)]">
          Satellite fires (VIIRS, {live.fires.windowHours} h): {live.fires.regionCount} in {live.fires.regionLabel}, {live.fires.nearCityCount} within 50 km. Shown as a separate layer; not attributed to any zone value.
        </li>
      )}
    </ul>
  );
}

function MethodNotes() {
  const live = useMumbaiStore((s) => s.live);
  const m = live?.method;
  return (
    <div className="flex flex-col gap-2 py-1 text-[12px] leading-snug">
      <p>
        <strong>Zone values.</strong> Stations within {m?.stationRadiusKm ?? MUMBAI.stationRadiusKm} km of a zone anchor are combined by inverse distance (observations
        at most {m?.maxObservationAgeHours ?? 3} h old). A station within 2 km makes the zone OBSERVED, farther ones ESTIMATED. With no fresh station the zone takes
        the CAMS model value: {m?.modelResolution ?? MUMBAI.modelResolution}. It is labelled MODELLED and is not neighbourhood detail.
      </p>
      <p>
        <strong>AQI.</strong> Indian National AQI sub-indices from the latest hourly PM2.5 / PM10. The official AQI uses 24-hour averages, so every value is
        indicative. Missing values are hatched grey, never coloured as clean air.
      </p>
      <p>
        <strong>Geography.</strong> © OpenStreetMap contributors (ODbL): coastline, roads, rail, buildings and land use. Terrain: AWS Terrain Tiles. Building
        heights are tagged where OSM has them, otherwise estimated and flagged. Traffic, trains, ships and aircraft are simulated on the real network.
      </p>
    </div>
  );
}

function Overview() {
  const k = useMumbaiStore((s) => s.kpis);
  const zones = useMumbaiStore((s) => s.zones);
  const top = MUMBAI_ZONES.map((z) => ({ z, a: zones[z.id]?.aqi ?? null }))
    .filter((x) => x.a !== null)
    .sort((a, b) => b.a! - a.a!)
    .slice(0, 5);
  return (
    <div className="grid gap-3 py-1 sm:grid-cols-2">
      <div className="flex flex-col gap-1.5">
        <span className="aq-eyebrow">Highest now</span>
        {top.length === 0 && <span className="text-[12px] text-[var(--muted)]">No zone values yet.</span>}
        {top.map(({ z, a }) => (
          <button key={z.id} type="button" className="aq-row py-1" onClick={() => flyToZone(z.id)}>
            <span className="flex-1 text-left">{z.name}</span>
            <span className="aq-num font-semibold" style={{ color: getAqiBand(a!).color }}>{a}</span>
          </button>
        ))}
      </div>
      <div className="flex flex-col gap-1.5">
        <span className="aq-eyebrow">Coverage</span>
        <div className="flex h-2.5 overflow-hidden rounded-full">
          {(Object.keys(k.byProvenance) as Provenance[]).map((p) =>
            k.byProvenance[p] ? <span key={p} title={`${p}: ${k.byProvenance[p]}`} style={{ width: `${(k.byProvenance[p] / k.zoneCount) * 100}%`, background: PROVENANCE_INFO[p].color }} /> : null,
          )}
        </div>
        <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-[var(--muted)]">
          {(Object.keys(k.byProvenance) as Provenance[])
            .filter((p) => k.byProvenance[p])
            .map((p) => (
              <span key={p}>
                <span className="mr-1 inline-block h-2 w-2 rounded-[2px]" style={{ background: PROVENANCE_INFO[p].color }} />
                {PROVENANCE_INFO[p].label} {k.byProvenance[p]}
              </span>
            ))}
        </div>
      </div>
    </div>
  );
}

function HistoryBar() {
  const history = useMumbaiStore((s) => s.history);
  const i = useMumbaiStore((s) => s.historyIndex);
  const set = useMumbaiStore((s) => s.setHistoryIndex);
  if (history.length === 0)
    return <p className="text-[12px] text-[var(--muted)]">No recorded history yet: the pipeline records a point every refresh (10 min locally, 30 min on AWS).</p>;
  return (
    <div className="flex items-center gap-3">
      <input type="range" className="aq-range flex-1" min={0} max={history.length - 1} value={i} onChange={(e) => set(Number(e.target.value))} aria-label="Recorded time" />
      <span className="aq-num w-[150px] text-right text-[12px]">{fmtTime(history[i]?.time)}</span>
    </div>
  );
}

function DemoBar() {
  const v = useMumbaiStore((s) => s.demoIntensity);
  const set = useMumbaiStore((s) => s.setDemoIntensity);
  return (
    <div className="flex items-center gap-3 text-[12px]">
      <span className="aq-tag" style={{ background: "#c2410c1a", color: "#c2410c" }}>DEMO</span>
      <span className="text-[var(--muted)]">Synthetic field, not data</span>
      <input type="range" className="aq-range flex-1" min={0.4} max={4} step={0.1} value={v} onChange={(e) => set(Number(e.target.value))} aria-label="Demo severity" />
    </div>
  );
}

export function MumbaiBottom() {
  const tab = useMumbaiStore((s) => s.bottomTab);
  const open = useMumbaiStore((s) => s.bottomOpen);
  const setTab = useMumbaiStore((s) => s.setBottomTab);
  const setOpen = useMumbaiStore((s) => s.setBottomOpen);
  const mode = useMumbaiStore((s) => s.mode);
  return (
    <div className="aq-panel pointer-events-auto flex flex-col overflow-hidden">
      {mode !== "live" && <div className="border-b border-[var(--line)] px-3 py-2">{mode === "history" ? <HistoryBar /> : <DemoBar />}</div>}
      <div className="flex items-center gap-1 px-2 py-1.5">
        {TABS.map((t) => (
          <button key={t.id} type="button" className={`aq-btn h-7 ${tab === t.id && open ? "is-active" : ""}`} onClick={() => (tab === t.id && open ? setOpen(false) : setTab(t.id))}>
            {t.label}
          </button>
        ))}
        <div className="flex-1" />
        <button type="button" className="aq-icon-btn" aria-label={open ? "Collapse" : "Expand"} onClick={() => setOpen(!open)}>
          {open ? <ChevronDown size={15} /> : <ChevronUp size={15} />}
        </button>
      </div>
      {open && (
        <div className="aq-scroll max-h-[200px] overflow-y-auto border-t border-[var(--line)] px-3 py-1.5">
          {tab === "overview" && <Overview />}
          {tab === "zones" && <ZonesTable />}
          {tab === "stations" && <StationsList />}
          {tab === "sources" && <SourcesList />}
          {tab === "method" && <MethodNotes />}
        </div>
      )}
    </div>
  );
}

// ── Legend ───────────────────────────────────────────────────────────────────
export function MumbaiLegend() {
  const metric = useMumbaiStore((s) => s.metric);
  return (
    <div className="aq-panel pointer-events-auto flex flex-col gap-2 px-3 py-2.5">
      <div className="flex items-center justify-between">
        <span className="aq-eyebrow">{metric === "aqi" ? "Indian AQI (indicative)" : `${METRIC_LABEL[metric]} sub-index`}</span>
        <span className="inline-flex items-center gap-1 text-[10.5px] text-[var(--muted)]">
          <span className="inline-block h-2.5 w-3.5 rounded-[2px]" style={{ background: "repeating-linear-gradient(45deg,#8a8a8a 0 2px,#c4c4c4 2px 4px)" }} />
          No data
        </span>
      </div>
      <div className="flex h-2 overflow-hidden rounded-full">
        {AQI_BANDS.map((b) => (
          <span key={b.category} className="flex-1" style={{ background: b.color }} title={`${b.category} ${b.min}–${b.max}`} />
        ))}
      </div>
      <div className="flex justify-between text-[9.5px] text-[var(--muted)]">
        {AQI_BANDS.map((b) => (
          <span key={b.category}>{b.min}</span>
        ))}
      </div>
      <p className="text-[9.5px] leading-snug text-[var(--faint)]">© OpenStreetMap contributors · AWS Terrain Tiles · CAMS / Open-Meteo</p>
    </div>
  );
}

// ── Loading and help ─────────────────────────────────────────────────────────
export function MumbaiLoading() {
  const a = useMumbaiStore((s) => s.assets);
  if (a.ready && !a.error) return null;
  const pct = Math.round((a.loaded / Math.max(1, a.total)) * 100);
  return (
    <div className="pointer-events-none absolute inset-0 z-40 grid place-items-center">
      <div className="aq-panel-strong flex w-[300px] flex-col gap-2 p-4">
        <span className="aq-eyebrow">Building Mumbai</span>
        {a.error ? (
          <p className="text-[12px] text-[#b91c1c]">Geography failed to load: {a.error}. Run node scripts/mumbai/build-assets.ts.</p>
        ) : (
          <>
            <div className="h-1.5 overflow-hidden rounded-full bg-[var(--line-strong)]">
              <div className="h-full bg-[var(--accent)] transition-[width]" style={{ width: `${pct}%` }} />
            </div>
            <p className="text-[11px] text-[var(--muted)]">Coastline, terrain, roads, rail and buildings from OpenStreetMap · {pct}%</p>
          </>
        )}
      </div>
    </div>
  );
}

export function MumbaiHelp({ onClose }: { onClose: () => void }) {
  return (
    <div className="pointer-events-auto absolute inset-0 z-50 grid place-items-center bg-black/20 p-4" onClick={onClose}>
      <div className="aq-panel-strong max-w-md p-5 text-[12.5px] leading-relaxed" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="How to use the map">
        <div className="mb-2 flex items-center justify-between">
          <span className="aq-eyebrow">Controls</span>
          <button type="button" className="aq-icon-btn" aria-label="Close help" onClick={onClose}>
            <X size={15} />
          </button>
        </div>
        <ul className="flex flex-col gap-1">
          <li>Drag to pan · right-drag to rotate · scroll to zoom toward the cursor</li>
          <li>WASD / arrows pan · Q / E rotate · + / − zoom · R resets the view</li>
          <li>Click a zone, building, landmark or station for details · Esc clears</li>
        </ul>
        <div className="mt-3 flex items-start gap-2 text-[11.5px] text-[var(--muted)]">
          <Info size={14} className="mt-0.5 shrink-0" />
          Labels: OBSERVED (station ≤ 2 km), ESTIMATED (stations 2–6 km), MODELLED (CAMS ~45 km grid), CACHED (snapshot &gt; 90 min old), UNAVAILABLE, DEMO.
        </div>
      </div>
    </div>
  );
}
