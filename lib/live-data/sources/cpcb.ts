/**
 * CPCB "Real time Air Quality Index from various locations" on the Open
 * Government Data platform (data.gov.in). Hourly, per station and pollutant.
 * Free API key from https://data.gov.in (My Account → API key).
 * Resource: https://data.gov.in/resource/real-time-air-quality-index-various-locations
 *
 * The feed publishes one row per (station, pollutant) with min / max / avg
 * values on the AQI sub-index scale (the same table as the CPCB station
 * dashboard), so values are converted back to concentrations with the CPCB
 * breakpoints. The live feed is not QA/QC'd: rows are gated in ../quality.ts.
 *
 * Verified against the live feed (Nov 2026): CO at IGI Airport reads ~122,
 * which is only plausible as a sub-index (CO concentrations are ~1–3 mg/m³).
 */
import { concentrationForIndex } from "../../aqi";
import type { StationObservation } from "../../../types/live";
import { type FetchFn, getJson } from "../http";
import { type CityConfig, DELHI, inBox } from "../city";

export const CPCB_RESOURCE_ID = "3b01bcb8-0b14-4abf-b6f2-c1bfd384ba69";
export const CPCB_API = `https://api.data.gov.in/resource/${CPCB_RESOURCE_ID}`;
export const CPCB_VALUES_ARE_SUBINDEX = true;

/** Field names have changed over time (`avg_value` → `pollutant_avg`); accept both. */
interface CpcbRecord {
  state?: string;
  city?: string;
  station?: string;
  last_update?: string;
  latitude?: string | number;
  longitude?: string | number;
  pollutant_id?: string;
  avg_value?: string | number;
  pollutant_avg?: string | number;
}

const num = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" && v !== "NA" ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
};

/** "29-11-2026 09:00:00" in IST → ISO UTC. */
export function parseCpcbTime(s: string | undefined): string | null {
  const m = s?.match(/^(\d{2})-(\d{2})-(\d{4}) (\d{2}):(\d{2}):(\d{2})$/);
  if (!m) return null;
  const [, dd, mm, yyyy, hh, mi, ss] = m;
  const t = Date.parse(`${yyyy}-${mm}-${dd}T${hh}:${mi}:${ss}+05:30`);
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
}

/** Gas pollutants kept as sub-indices (source signatures), by CPCB `pollutant_id`. */
const GASES: Record<string, keyof NonNullable<StationObservation["subIndex"]>> = { NO2: "no2", SO2: "so2", CO: "co", OZONE: "o3", NH3: "nh3" };

export function parseCpcbRecords(records: readonly CpcbRecord[], city: CityConfig = DELHI): StationObservation[] {
  const byStation = new Map<string, StationObservation>();
  for (const r of records) {
    const pollutant = r.pollutant_id?.trim() ?? "";
    const gas = GASES[pollutant];
    if (pollutant !== "PM2.5" && pollutant !== "PM10" && !gas) continue;
    const lat = num(r.latitude);
    const lon = num(r.longitude);
    const observedAt = parseCpcbTime(r.last_update);
    const raw = num(r.pollutant_avg ?? r.avg_value);
    if (!r.station || lat === null || lon === null || !observedAt || raw === null || raw <= 0 || raw > 500) continue;
    if (!inBox(city.bbox, lat, lon)) continue;
    const id = `cpcb:${r.station.trim()}`;
    const s = byStation.get(id) ?? { id, name: r.station.trim(), source: "cpcb" as const, lat, lon, observedAt };
    if (gas) {
      s.subIndex = { ...s.subIndex, [gas]: Math.round(raw) };
    } else {
      const value = CPCB_VALUES_ARE_SUBINDEX ? concentrationForIndex(pollutant as "PM2.5" | "PM10", raw) : raw;
      if (pollutant === "PM2.5") s.pm25 = value;
      else s.pm10 = value;
      if (observedAt < s.observedAt) s.observedAt = observedAt;
    }
    byStation.set(id, s);
  }
  // A station that reported only gases still has no PM value for the AQI map.
  return [...byStation.values()].filter((s) => s.pm25 !== undefined || s.pm10 !== undefined);
}

export async function fetchCpcbStations(apiKey: string, fetchFn: FetchFn, city: CityConfig = DELHI): Promise<StationObservation[]> {
  const params = new URLSearchParams({ "api-key": apiKey, format: "json", limit: "2000", "filters[state]": city.cpcbState });
  if (city.cpcbCity) params.set("filters[city]", city.cpcbCity);
  const body = await getJson<{ records?: CpcbRecord[]; status?: string; message?: string }>(fetchFn, `${CPCB_API}?${params}`, {
    timeoutMs: 20_000,
  });
  if (!Array.isArray(body.records)) throw new Error(body.message ?? "no records in response");
  return parseCpcbRecords(body.records, city);
}
