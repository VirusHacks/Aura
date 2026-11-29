/**
 * LiveSnapshot → the dashboard's ZoneReading / TrendPoint shapes, so every
 * existing view (3D heatmap, labels, KPIs, tables, charts) renders live values
 * without knowing where they came from. Readings carry `live` provenance and
 * `simulated: false`; a zone the snapshot lacks keeps its scenario reading and
 * stays labelled simulated.
 */
import { getAqiCategory } from "../aqi";
import { TIME_STEPS, computeZoneReading, summarize, type TrendPoint } from "../simulation-engine";
import type { ScenarioPresetId, TimeStep, ZoneDataset, ZoneReading } from "../../types/air-quality";
import type { LiveSnapshot } from "../../types/live";

/** IST hour (0–23) of an ISO time. */
export function istHour(iso: string): number {
  const d = new Date(iso);
  return Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone: "Asia/Kolkata" }).format(d));
}

export function istClock(iso: string): string {
  return new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Asia/Kolkata" }).format(new Date(iso));
}

/** The scenario step whose hour is nearest the given IST hour (drives lighting and source activity). */
export function stepForHour(hour: number): TimeStep {
  const dist = (h: number) => Math.min(Math.abs(h - hour), 24 - Math.abs(h - hour));
  return TIME_STEPS.reduce((best, s) => (dist(s.hour) < dist(best.hour) ? s : best), TIME_STEPS[0]);
}

const periodFor = (hour: number): TimeStep["period"] =>
  hour >= 5 && hour < 12 ? "Morning" : hour >= 12 && hour < 17 ? "Afternoon" : hour >= 17 && hour < 22 ? "Evening" : "Night";

export function liveReadings(dataset: ZoneDataset, snapshot: LiveSnapshot, fallbackPreset: ScenarioPresetId): ZoneReading[] {
  const byZone = new Map(snapshot.zones.map((z) => [z.zoneId, z]));
  const fallbackStep = stepForHour(istHour(snapshot.generatedAt)).index;
  const w = snapshot.weather;
  return dataset.zones.map((zone) => {
    const base = computeZoneReading(zone, fallbackStep, fallbackPreset, dataset.provenance);
    const v = byZone.get(zone.id);
    if (!v) return base;
    return {
      ...base,
      aqi: v.aqi,
      category: getAqiCategory(v.aqi),
      pm25: Math.round(v.pm25),
      pm10: Math.round(v.pm10),
      dominant: v.dominant,
      temperature: w ? Math.round(w.temperature) : base.temperature,
      windSpeed: w ? w.windSpeed : base.windSpeed,
      windFrom: w ? w.windFrom : base.windFrom,
      timestamp: v.observedAt,
      provenance: "verified",
      simulated: false,
      live: { kind: v.kind, observedAt: v.observedAt, stations: v.stations },
    };
  });
}

/**
 * Next-24 h trend from the bias-corrected CAMS forecast, sampled every 3 h so
 * it lines up with the existing 8-step charts. Labels are IST clock times.
 */
export function liveTrend(dataset: ZoneDataset, snapshot: LiveSnapshot, readings: ZoneReading[]): TrendPoint[] {
  const byZone = new Map(snapshot.zones.map((z) => [z.zoneId, z]));
  const first = snapshot.zones.find((z) => z.forecast.length > 0);
  if (!first) return [];
  const times = first.forecast.filter((_, i) => i % 3 === 0).slice(0, 8).map((p) => p.time);
  return times.map((time, index) => {
    const hour = istHour(time);
    const point: TrendPoint = { index, label: istClock(time), period: periodFor(hour) };
    const atTime: ZoneReading[] = readings.map((r) => {
      const f = byZone.get(r.id)?.forecast.find((p) => p.time === time);
      return f ? { ...r, aqi: f.aqi, pm25: Math.round(f.pm25) } : r;
    });
    for (const r of atTime) point[r.id] = r.aqi;
    const s = summarize(atTime);
    point.city = s.avgAqi;
    for (const ra of s.regionAverages) point[`region:${ra.region}`] = ra.avgAqi;
    return point;
  });
}

/** "12 min ago" style age for provenance labels. */
export function ageLabel(iso: string, now: Date = new Date()): string {
  const mins = Math.max(0, Math.round((now.getTime() - Date.parse(iso)) / 60_000));
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const h = Math.floor(mins / 60);
  return `${h} h ${mins % 60} min ago`;
}

/** Best (cleanest) hour in the next `hours` of a zone's forecast, for "leave later" advice. */
export function cleanestHour(snapshot: LiveSnapshot, zoneId: string, hours = 12): { time: string; aqi: number; nowAqi: number } | null {
  const z = snapshot.zones.find((x) => x.zoneId === zoneId);
  if (!z || z.forecast.length === 0) return null;
  const window = z.forecast.slice(0, hours);
  const best = window.reduce((a, b) => (b.aqi < a.aqi ? b : a), window[0]);
  return { time: best.time, aqi: best.aqi, nowAqi: z.aqi };
}
