/**
 * Air data for the selected city: fetched live, falling back to the device
 * cache, and never letting a late answer for one city overwrite another.
 */
import { createStore } from "zustand/vanilla";
import type { CityId } from "@aura/lib/cities/registry";
import { type Api, ApiError, OFFLINE_MESSAGE } from "@/lib/api";
import { type Kv, loadSnapshot, saveSnapshot } from "@/lib/cache";
import { type CityView, cityTrend, cityView } from "@/lib/cityView";

export interface AirState {
  city: CityId;
  view: CityView | null;
  trend: { time: string; aqi: number }[];
  loading: boolean;
  error: string | null;
  setCity(city: CityId): Promise<void>;
  refresh(): Promise<void>;
}

const CITY_KEY = "aura.city";

export function createAirStore(deps: { api: Api; kv: Kv; now?: () => Date }) {
  const now = deps.now ?? (() => new Date());
  let generation = 0;

  return createStore<AirState>()((set, get) => {
    async function load(city: CityId) {
      const mine = ++generation;
      set({ loading: true, error: null });
      // Show what we have at once (cached), then replace it with fresh data.
      const cached = await loadSnapshot(deps.kv, city);
      if (mine !== generation) return;
      if (cached && !get().view) set({ view: cityView(city, cached, now(), true) });
      try {
        const [snapshot, points] = await Promise.all([deps.api.live(city), deps.api.history(city, 24).catch(() => [])]);
        if (mine !== generation) return;
        await saveSnapshot(deps.kv, snapshot);
        set({ view: cityView(city, snapshot, now(), false), trend: cityTrend(city, points), loading: false, error: null });
      } catch (err) {
        if (mine !== generation) return;
        const message = err instanceof ApiError ? err.message : OFFLINE_MESSAGE;
        set({ view: cityView(city, cached, now(), true), loading: false, error: message });
      }
    }

    return {
      city: "delhi",
      view: null,
      trend: [],
      loading: false,
      error: null,
      async setCity(city) {
        if (city === get().city && get().view) return;
        set({ city, view: null, trend: [] });
        await deps.kv.setItem(CITY_KEY, city);
        await load(city);
      },
      refresh: () => load(get().city),
    };
  });
}

/** The city chosen last time, if any. */
export async function savedCity(kv: Kv): Promise<CityId | null> {
  const c = await kv.getItem(CITY_KEY);
  return c === "delhi" || c === "mumbai" ? c : null;
}
