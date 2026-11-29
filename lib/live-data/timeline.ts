/**
 * The real timeline: what the pipeline recorded over the last 24 h, the current
 * snapshot, and the next 24 h of forecast. Every point says what it is, so the
 * UI can label a value "Recorded 08:00", "Now" or "Forecast 14:00" without
 * guessing.
 */
import { summarize, type TrendPoint } from "../simulation-engine";
import type { TimeStep, ZoneReading } from "../../types/air-quality";
import type { LiveHistoryPoint, LiveSnapshot, LiveValueKind } from "../../types/live";
import { istClock, istHour } from "./readings";

export type TimelineKind = "recorded" | "now" | "forecast";

export interface TimelineValue {
  aqi: number;
  pm25: number;
  pm10: number;
  kind: LiveValueKind | "forecast";
}

export interface TimelinePoint {
  time: string;
  kind: TimelineKind;
  label: string;
  values: Record<string, TimelineValue>;
}

export interface Timeline {
  points: TimelinePoint[];
  nowIndex: number;
}

const HOUR = 3600_000;
const WINDOW_HOURS = 24;

const periodFor = (hour: number): TimeStep["period"] =>
  hour >= 5 && hour < 12 ? "Morning" : hour >= 12 && hour < 17 ? "Afternoon" : hour >= 17 && hour < 22 ? "Evening" : "Night";

export function buildTimeline(snapshot: LiveSnapshot, history: readonly LiveHistoryPoint[]): Timeline {
  const now = Date.parse(snapshot.generatedAt);

  // Recorded: one point per clock hour (the latest snapshot in that hour), last 24 h, before "now".
  const byHour = new Map<number, LiveHistoryPoint>();
  for (const h of history) {
    const t = Date.parse(h.time);
    if (!Number.isFinite(t) || t >= now - 20 * 60_000 || now - t > WINDOW_HOURS * HOUR) continue;
    const hour = Math.floor(t / HOUR);
    const prev = byHour.get(hour);
    if (!prev || Date.parse(prev.time) < t) byHour.set(hour, h);
  }
  const recorded: TimelinePoint[] = [...byHour.values()]
    .sort((a, b) => a.time.localeCompare(b.time))
    .map((h) => ({ time: h.time, kind: "recorded", label: istClock(h.time), values: h.zones }));

  const nowValues: Record<string, TimelineValue> = {};
  for (const z of snapshot.zones) nowValues[z.zoneId] = { aqi: z.aqi, pm25: z.pm25, pm10: z.pm10, kind: z.kind };
  const nowPoint: TimelinePoint = { time: snapshot.generatedAt, kind: "now", label: "Now", values: nowValues };

  // Forecast: hourly, strictly after now.
  const forecastTimes = new Set<string>();
  for (const z of snapshot.zones) for (const f of z.forecast) if (Date.parse(f.time) > now + 30 * 60_000 && Date.parse(f.time) - now <= WINDOW_HOURS * HOUR) forecastTimes.add(f.time);
  const forecast: TimelinePoint[] = [...forecastTimes].sort().map((time) => {
    const values: Record<string, TimelineValue> = {};
    for (const z of snapshot.zones) {
      const f = z.forecast.find((p) => p.time === time);
      // PM10 scales with PM2.5 from the zone's current ratio (the forecast carries AQI and PM2.5).
      if (f) values[z.zoneId] = { aqi: f.aqi, pm25: f.pm25, pm10: z.pm25 > 0 ? Math.round((f.pm25 * z.pm10) / z.pm25) : z.pm10, kind: "forecast" };
    }
    return { time, kind: "forecast", label: istClock(time), values };
  });

  return { points: [...recorded, nowPoint, ...forecast], nowIndex: recorded.length };
}

/** Readings at a timeline point: the live readings with that point's values. */
export function readingsAt(base: ZoneReading[], point: TimelinePoint): ZoneReading[] {
  if (point.kind === "now") return base;
  return base.map((r) => {
    const v = point.values[r.id];
    if (!v || !r.live) return r;
    return {
      ...r,
      aqi: v.aqi,
      pm25: Math.round(v.pm25),
      pm10: Math.round(v.pm10),
      timestamp: point.time,
      live: { kind: v.kind, observedAt: point.time, stations: point.kind === "recorded" ? [] : r.live.stations },
    };
  });
}

/**
 * Chart series: every 3rd hour around "now" (now always included), so the
 * existing charts and the zone × time table stay readable.
 */
export function timelineTrend(timeline: Timeline, base: ZoneReading[]): { trend: TrendPoint[]; pointIndex: number[] } {
  const keep = timeline.points.map((_, i) => i).filter((i) => (i - timeline.nowIndex) % 3 === 0);
  const trend = keep.map((i, index) => {
    const p = timeline.points[i];
    const readings = readingsAt(base, p);
    const point: TrendPoint = { index, label: p.label, period: periodFor(istHour(p.time)) };
    for (const r of readings) point[r.id] = r.aqi;
    const s = summarize(readings);
    point.city = s.avgAqi;
    for (const ra of s.regionAverages) point[`region:${ra.region}`] = ra.avgAqi;
    return point;
  });
  return { trend, pointIndex: keep };
}

/** Index in the sampled trend nearest to a timeline index. */
export function trendIndexFor(pointIndex: number[], timelineIndex: number): number {
  let best = 0;
  pointIndex.forEach((p, i) => {
    if (Math.abs(p - timelineIndex) < Math.abs(pointIndex[best] - timelineIndex)) best = i;
  });
  return best;
}
