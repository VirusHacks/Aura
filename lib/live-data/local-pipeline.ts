/**
 * Local (no-AWS) pipeline for the Next.js server: builds snapshots with the
 * same library the AWS ingestion Lambda uses, caches them for 10 minutes and
 * keeps the last 24 h in memory as the recorded history. In AWS the history
 * lives in DynamoDB and is served by GET /v1/air/history.
 */
import { toHistoryPoint, type LiveHistoryPoint, type LiveSnapshot } from "../../types/live";
import { buildLiveSnapshot } from "./snapshot";

const TTL_MS = 10 * 60_000;
const HISTORY_MS = 24 * 3600_000;

const state: { cache: { at: number; snapshot: LiveSnapshot } | null; inFlight: Promise<LiveSnapshot> | null; history: LiveHistoryPoint[] } = {
  cache: null,
  inFlight: null,
  history: [],
};

export function localKeys() {
  return {
    openaq: process.env.OPENAQ_API_KEY || undefined,
    dataGovIn: process.env.DATA_GOV_IN_API_KEY || undefined,
    firms: process.env.FIRMS_MAP_KEY || undefined,
  };
}

export async function localSnapshot(): Promise<LiveSnapshot> {
  if (state.cache && Date.now() - state.cache.at < TTL_MS) return state.cache.snapshot;
  state.inFlight ??= buildLiveSnapshot({ pipeline: "local", keys: localKeys() })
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

export function localHistory(): LiveHistoryPoint[] {
  return state.history;
}
