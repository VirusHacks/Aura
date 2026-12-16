"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Clock3, HelpCircle, Layers, Map as MapIcon, Moon, Search, Sun, Sunrise, Sunset } from "lucide-react";
import { MUMBAI_REGIONS, MUMBAI_ZONES } from "@/data/mumbai-zones";
import { getAqiBand } from "@/lib/aqi";
import { METRIC_LABEL, type AirMetric } from "@/lib/cities/mumbai-air";
import { ROUTES } from "@/lib/routes";
import { LAYER_INFO, resolveMumbaiLighting, useMumbaiStore, type MumbaiLayer, type MumbaiLighting, type MumbaiMode } from "@/store/mumbai-store";
import { Popover } from "../ui/Popover";
import { CitySwitcher } from "../ui/CitySwitcher";
import { flyToLandmark, flyToRegion, flyToZone, useGeoIndex } from "./navigation";

function Logo() {
  return (
    <Link href={ROUTES.home} className="flex items-center gap-2.5 pr-1" aria-label="Aura home">
      <svg width="26" height="26" viewBox="0 0 26 26" aria-hidden>
        <circle cx="13" cy="13" r="11.5" fill="none" stroke="var(--accent)" strokeWidth="1.6" />
        <path d="M5 15.5c2.4-2.6 4.6-2.6 7 0s4.6 2.6 7 0" fill="none" stroke="var(--accent)" strokeWidth="1.6" strokeLinecap="round" />
        <path d="M7 10.5c2-2 4-2 6 0s4 2 6 0" fill="none" stroke="var(--ink)" strokeWidth="1.6" strokeLinecap="round" opacity="0.55" />
      </svg>
      <div className="hidden whitespace-nowrap leading-none min-[400px]:block">
        <div className="text-[13.5px] font-bold tracking-[0.18em] text-[var(--ink)]">AURA</div>
        <div className="mt-[3px] text-[8px] font-semibold tracking-[0.16em] text-[var(--muted)] sm:text-[8.5px] sm:tracking-[0.2em]">MUMBAI AIR INTELLIGENCE</div>
      </div>
    </Link>
  );
}

const MODES: { id: MumbaiMode; label: string }[] = [
  { id: "live", label: "Live" },
  { id: "history", label: "History" },
  { id: "demo", label: "Demo" },
];

function ModeSwitch() {
  const mode = useMumbaiStore((s) => s.mode);
  const setMode = useMumbaiStore((s) => s.setMode);
  return (
    <div className="flex items-center gap-0.5 rounded-[10px] bg-[var(--hover)] p-0.5" role="radiogroup" aria-label="Data mode">
      {MODES.map((m) => (
        <button
          key={m.id}
          type="button"
          role="radio"
          aria-checked={mode === m.id}
          className={`h-7 rounded-[8px] px-2 text-[12px] font-medium transition-colors sm:px-2.5 ${mode === m.id ? "bg-[var(--panel-solid)] text-[var(--ink)] shadow-sm" : "text-[var(--muted)] hover:text-[var(--ink)]"}`}
          onClick={() => setMode(m.id)}
        >
          {m.label}
        </button>
      ))}
    </div>
  );
}

function MetricSwitch() {
  const metric = useMumbaiStore((s) => s.metric);
  const setMetric = useMumbaiStore((s) => s.setMetric);
  return (
    <div className="flex items-center gap-0.5 rounded-[10px] bg-[var(--hover)] p-0.5" role="radiogroup" aria-label="Pollutant shown on the map">
      {(Object.keys(METRIC_LABEL) as AirMetric[]).map((m) => (
        <button
          key={m}
          type="button"
          role="radio"
          aria-checked={metric === m}
          className={`h-7 rounded-[8px] px-1.5 text-[12px] font-medium sm:px-2 ${metric === m ? "bg-[var(--panel-solid)] text-[var(--ink)] shadow-sm" : "text-[var(--muted)] hover:text-[var(--ink)]"}`}
          onClick={() => setMetric(m)}
        >
          {METRIC_LABEL[m]}
        </button>
      ))}
    </div>
  );
}

function SearchBox() {
  const [q, setQ] = useState("");
  const index = useGeoIndex();
  const live = useMumbaiStore((s) => s.live);
  const results = useMemo(() => {
    const k = q.trim().toLowerCase();
    if (k.length < 2) return [];
    const zones = MUMBAI_ZONES.filter((z) => z.name.toLowerCase().includes(k)).map((z) => ({ kind: "Zone", id: z.id, name: z.name }));
    const landmarks = (index?.landmarks ?? []).filter((l) => l.name.toLowerCase().includes(k)).map((l) => ({ kind: "Landmark", id: l.id, name: l.name }));
    const stations = (live?.stations ?? []).filter((s) => s.name.toLowerCase().includes(k)).map((s) => ({ kind: "Station", id: s.id, name: s.name }));
    return [...zones, ...landmarks, ...stations].slice(0, 8);
  }, [q, index, live]);
  return (
    <Popover
      label="Search Mumbai"
      width={320}
      trigger={
        <>
          <Search size={15} />
          <span className="hidden xl:inline">Search</span>
        </>
      }
    >
      {(close) => (
        <div className="flex flex-col gap-1 p-1">
          <input autoFocus className="aq-input" placeholder="Zone, landmark or station" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search zones, landmarks and stations" />
          {results.map((r) => (
            <button
              key={`${r.kind}${r.id}`}
              type="button"
              className="aq-row"
              onClick={() => {
                if (r.kind === "Zone") flyToZone(r.id);
                else if (r.kind === "Landmark") flyToLandmark(r.id);
                else {
                  const s = live?.stations.find((x) => x.id === r.id);
                  if (s) useMumbaiStore.getState().select({ kind: "station", id: s.id });
                }
                close();
              }}
            >
              <span className="flex-1 truncate">{r.name}</span>
              <span className="text-[10.5px] text-[var(--muted)]">{r.kind}</span>
            </button>
          ))}
          {q.trim().length >= 2 && results.length === 0 && <p className="px-2 py-1.5 text-[12px] text-[var(--muted)]">No match.</p>}
        </div>
      )}
    </Popover>
  );
}

function RegionMenu() {
  const zones = useMumbaiStore((s) => s.zones);
  return (
    <Popover
      label="Mumbai regions"
      width={340}
      trigger={
        <>
          <MapIcon size={15} />
          <span className="hidden xl:inline">Regions</span>
        </>
      }
    >
      {(close) => (
        <div className="flex flex-col">
          <div className="aq-eyebrow px-2.5 pb-1.5 pt-2">Fly to region</div>
          {MUMBAI_REGIONS.map((r) => {
            const vals = MUMBAI_ZONES.filter((z) => z.region === r.id)
              .map((z) => zones[z.id]?.aqi)
              .filter((v): v is number => typeof v === "number");
            const avg = vals.length ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length) : null;
            return (
              <button
                key={r.id}
                type="button"
                className="aq-row items-start"
                onClick={() => {
                  flyToRegion(r.id);
                  close();
                }}
              >
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{r.name}</span>
                  <span className="line-clamp-2 block text-[11px] leading-snug text-[var(--muted)]">{r.description}</span>
                </span>
                <span className="shrink-0 pt-0.5 text-[12px] font-semibold" style={{ color: avg === null ? "var(--faint)" : getAqiBand(avg).color }}>
                  {avg ?? "—"}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </Popover>
  );
}

function LayerMenu() {
  const layers = useMumbaiStore((s) => s.layers);
  const toggle = useMumbaiStore((s) => s.toggleLayer);
  return (
    <Popover
      label="Map layers"
      width={280}
      align="right"
      trigger={
        <>
          <Layers size={15} />
          <span className="hidden xl:inline">Layers</span>
        </>
      }
    >
      {() => (
        <div className="flex flex-col">
          <div className="aq-eyebrow px-2.5 pb-1.5 pt-2">Layers</div>
          {(Object.keys(LAYER_INFO) as MumbaiLayer[]).map((l) => (
            <button key={l} type="button" role="switch" aria-checked={layers[l]} className="aq-row" onClick={() => toggle(l)}>
              <span className="aq-switch" data-on={layers[l]} aria-hidden />
              <span className="flex-1 text-left">{LAYER_INFO[l].label}</span>
              {LAYER_INFO[l].note && <span className="text-[10.5px] text-[var(--muted)]">{LAYER_INFO[l].note}</span>}
            </button>
          ))}
        </div>
      )}
    </Popover>
  );
}

const LIGHTS: { id: MumbaiLighting; label: string; icon: typeof Sun }[] = [
  { id: "auto", label: "Mumbai time", icon: Clock3 },
  { id: "day", label: "Day", icon: Sun },
  { id: "sunset", label: "Sunset", icon: Sunset },
  { id: "night", label: "Night · Queen's Necklace", icon: Moon },
];

function LightingMenu() {
  const lighting = useMumbaiStore((s) => s.lighting);
  const clock = useMumbaiStore((s) => Math.floor(s.clock / 60_000));
  const set = useMumbaiStore((s) => s.setLighting);
  const resolved = resolveMumbaiLighting(lighting, clock * 60_000);
  const Icon = resolved === "night" ? Moon : resolved === "sunset" ? Sunrise : Sun;
  return (
    <Popover label="Time of day" width={240} align="right" trigger={<Icon size={15} />}>
      {(close) => (
        <div className="flex flex-col">
          <div className="aq-eyebrow px-2.5 pb-1.5 pt-2">Lighting</div>
          {LIGHTS.map((l) => (
            <button
              key={l.id}
              type="button"
              className={`aq-row ${lighting === l.id ? "is-active" : ""}`}
              onClick={() => {
                set(l.id);
                close();
              }}
            >
              <l.icon size={14} />
              <span className="flex-1">{l.label}</span>
            </button>
          ))}
        </div>
      )}
    </Popover>
  );
}

function IstClock() {
  const minute = useMumbaiStore((s) => Math.floor(s.clock / 60_000));
  const label = minute === 0 ? "--:--" : new Date(minute * 60_000).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });
  return (
    <span className="hidden items-center gap-1.5 px-1 text-[12px] text-[var(--muted)] md:inline-flex" title="Mumbai time (IST)">
      <Clock3 size={13} />
      <span className="aq-num">{label} IST</span>
    </span>
  );
}

export function MumbaiTopBar({ onHelp }: { onHelp: () => void }) {
  return (
    <header className="pointer-events-auto absolute left-3 right-3 top-3 z-30">
      <div className="aq-panel flex h-[52px] items-center gap-1 px-2 sm:gap-1.5 sm:px-2.5">
        <Logo />
        <div className="mx-1 hidden h-6 w-px bg-[var(--line-strong)] sm:block" aria-hidden />
        <CitySwitcher current="mumbai" />
        <div className="hidden md:block">
          <RegionMenu />
        </div>
        <div className="flex-1" />
        <div className="hidden items-center gap-1.5 md:flex">
          <ModeSwitch />
          <div className="hidden lg:block">
            <MetricSwitch />
          </div>
        </div>
        <div className="flex-1" />
        <IstClock />
        <SearchBox />
        <LayerMenu />
        <LightingMenu />
        <button type="button" className="aq-icon-btn hidden sm:inline-flex" aria-label="Help" onClick={onHelp}>
          <HelpCircle size={16} />
        </button>
      </div>
      {/* Small screens: mode and pollutant get their own row. */}
      <div className="aq-panel mt-2 flex items-center justify-between gap-1.5 overflow-x-auto px-1.5 py-1 md:hidden [scrollbar-width:none]">
        <ModeSwitch />
        <MetricSwitch />
      </div>
      <div className="mt-2 hidden md:block lg:hidden">
        <div className="aq-panel inline-flex px-1.5 py-1">
          <MetricSwitch />
        </div>
      </div>
    </header>
  );
}
