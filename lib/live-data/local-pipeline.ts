/**
 * Local (no-AWS) pipeline for the Next.js server: builds snapshots with the
 * same library the AWS ingestion Lambda uses, caches them for 10 minutes and
 * keeps the last 24 h in memory as the recorded history. In AWS the history
 * lives in DynamoDB and is served by GET /v1/air/history.
 *
 * State is kept per city, so one city's cache, history or failure never
 * leaks into another's.
 */
import { toHistoryPoint, type LiveHistoryPoint, type LiveSnapshot } from "../../types/live";
import { DEFAULT_CITY, type CityId } from "../cities/registry";
import { CITY_CONFIGS } from "./city";
import { buildLiveSnapshot } from "./snapshot";

const TTL_MS = 10 * 60_000;
const HISTORY_MS = 24 * 3600_000;

interface CityState {
  cache: { at: number; snapshot: LiveSnapshot } | null;
  inFlight: Promise<LiveSnapshot> | null;
  history: LiveHistoryPoint[];
}

const states = new Map<CityId, CityState>();
const stateFor = (city: CityId): CityState => {
  let s = states.get(city);
  if (!s) {
    s = { cache: null, inFlight: null, history: [] };
    states.set(city, s);
  }
  return s;
};

export function localKeys() {
  return {
    openaq: process.env.OPENAQ_API_KEY || undefined,
    dataGovIn: process.env.DATA_GOV_IN_API_KEY || undefined,
    firms: process.env.FIRMS_MAP_KEY || undefined,
  };
}

export async function localSnapshot(city: CityId = DEFAULT_CITY): Promise<LiveSnapshot> {
  const state = stateFor(city);
  if (state.cache && Date.now() - state.cache.at < TTL_MS) return state.cache.snapshot;
  state.inFlight ??= buildLiveSnapshot({ pipeline: "local", keys: localKeys(), city: CITY_CONFIGS[city] })
    .then((snapshot) => {
      state.cache = { at: Date.now(), snapshot };
      const cutoff = Date.now() - HISTORY_MS;
      state.history = [...state.history.filter((h) => Date.parse(h.time) >= cutoff && h.time !== snapshot.generatedAt), toHistoryPoint(snapshot)];
      return snapshot;
    })
    .finally(() => {
      state.inFlight = null;
    });
  return state.inFlight;
}

export function localHistory(city: CityId = DEFAULT_CITY): LiveHistoryPoint[] {
  return stateFor(city).history;
}
