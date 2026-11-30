/**
 * Live intensity for each real emission hotspot, from measured signals only:
 *
 *   traffic        → NO₂ (or CO) sub-index at the nearest CPCB station that reports it
 *   industrial     → SO₂ sub-index, else the PM10 sub-index, at the nearest station
 *   waste-burning  → PM2.5 sub-index at the nearest station, raised to the maximum
 *                    when a satellite detects a fire within 3 km
 *
 * Plus every satellite fire detection inside the map as its own marker. The
 * intensity is a relative indicator for the map (sub-index ÷ 300, clamped), not an
 * emission estimate, and every marker says exactly what it is based on.
 */
import { subIndex } from "../aqi";
import { distanceKm, makeProjection, withGeo } from "../geo";
import { DEMO_ZONES } from "../../data/demo-zones";
import { WORLD } from "../city-layout";
import type { PollutionSource, SourceReading } from "../../types/air-quality";
import type { FireDetection, LiveSnapshot, StationObservation } from "../../types/live";

const STATION_RADIUS_KM = 5;
const FIRE_RADIUS_KM = 3;
const SCALE = 300;

const clamp01 = (v: number) => Math.min(1, Math.max(0.05, v));
const shortName = (name: string) => name.replace(/,?\s*Delhi\s*-?\s*(DPCC|CPCB|IMD|IITM)?$/i, "").trim();

type Pick = { value: number; label: string; station: StationObservation; km: number } | null;

function nearestWith(stations: readonly StationObservation[], at: { lat: number; lon: number }, read: (s: StationObservation) => { value: number; label: string } | null): Pick {
  let best: Pick = null;
  for (const s of stations) {
    const r = read(s);
    if (!r) continue;
    const km = distanceKm(at, s);
    if (km <= STATION_RADIUS_KM && (!best || km < best.km)) best = { ...r, station: s, km };
  }
  return best;
}

const pm25Index = (s: StationObservation) => (s.pm25 !== undefined ? { value: subIndex("PM2.5", s.pm25), label: "PM2.5 sub-index" } : null);
const pm10Index = (s: StationObservation) => (s.pm10 !== undefined ? { value: subIndex("PM10", s.pm10), label: "PM10 sub-index" } : null);

const READERS: Record<PollutionSource["category"], ((s: StationObservation) => { value: number; label: string } | null)[]> = {
  traffic: [(s) => (s.subIndex?.no2 !== undefined ? { value: s.subIndex.no2, label: "NO₂ sub-index" } : null), (s) => (s.subIndex?.co !== undefined ? { value: s.subIndex.co, label: "CO sub-index" } : null)],
  industrial: [(s) => (s.subIndex?.so2 !== undefined ? { value: s.subIndex.so2, label: "SO₂ sub-index" } : null), pm10Index],
  "waste-burning": [pm25Index],
  construction: [pm10Index],
  commercial: [pm25Index],
};

let projection: ReturnType<typeof makeProjection> | undefined;
function toWorld(p: { lat: number; lon: number }): [number, number] | null {
  projection ??= makeProjection(withGeo(DEMO_ZONES));
  const w = projection?.toWorld(p);
  if (!w || w.x < WORLD.minX + 4 || w.x > WORLD.maxX - 4 || w.z < WORLD.minZ + 4 || w.z > WORLD.maxZ - 4) return null;
  return [w.x, w.z];
}

function nearestZoneId(p: { lat: number; lon: number }): string {
  let best = { id: DEMO_ZONES[0].id, d: Infinity };
  for (const z of withGeo(DEMO_ZONES)) {
    if (!z.geo) continue;
    const d = distanceKm(p, z.geo);
    if (d < best.d) best = { id: z.id, d };
  }
  return best.id;
}

export function liveSourceReadings(sources: readonly PollutionSource[], snapshot: LiveSnapshot): SourceReading[] {
  const fires: FireDetection[] = snapshot.fires?.nearCity ?? [];
  const out: SourceReading[] = sources.map((src) => {
    let pick: Pick = null;
    for (const read of READERS[src.category]) {
      pick = nearestWith(snapshot.stations, src.geo, read);
      if (pick) break;
    }
    const fireNear = src.category === "waste-burning" ? fires.filter((f) => distanceKm(src.geo, f) <= FIRE_RADIUS_KM) : [];
    if (fireNear.length > 0) {
      return { ...src, activity: 1, live: true, basis: `Satellite fire detected ${fireNear.length > 1 ? `(${fireNear.length} detections)` : ""} within ${FIRE_RADIUS_KM} km · NASA FIRMS`.replace("  ", " ") };
    }
    if (!pick) return { ...src, activity: 0.05, live: false, basis: `No station within ${STATION_RADIUS_KM} km reports this signal` };
    return {
      ...src,
      activity: Math.round(clamp01(pick.value / SCALE) * 100) / 100,
      live: true,
      basis: `${pick.label} ${Math.round(pick.value)} · ${shortName(pick.station.name)} (${pick.km.toFixed(1)} km)`,
    };
  });

  // Satellite fire detections inside the map that are not at a listed landfill.
  fires.forEach((f, i) => {
    if (out.some((s) => s.category === "waste-burning" && distanceKm(s.geo, f) <= FIRE_RADIUS_KM)) return;
    const position = toWorld(f);
    if (!position) return;
    const t = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Asia/Kolkata" }).format(new Date(f.detectedAt));
    out.push({
      id: `fire-${i}`,
      name: "Satellite-detected fire",
      category: "waste-burning",
      zoneId: nearestZoneId(f),
      position,
      geo: { lat: f.lat, lon: f.lon },
      note: `Thermal anomaly seen by the VIIRS satellite sensor at ${t} IST (${f.confidence} confidence, ${Math.round(f.frp)} MW).`,
      activity: 1,
      live: true,
      basis: "NASA FIRMS satellite detection, last 24 h",
    });
  });
  return out;
}

/** Without live data the markers stay at their real places with no claimed intensity. */
export function offlineSourceReadings(sources: readonly PollutionSource[]): SourceReading[] {
  return sources.map((s) => ({ ...s, activity: 0.3, live: false, basis: "Live signal unavailable" }));
}
