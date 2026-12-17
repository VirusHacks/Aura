/**
 * The app's single instances: storage, settings, API client and stores, plus
 * React hooks onto them. Screens import from here; logic lives in src/lib.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import { useStore } from "zustand";
import { createApi } from "@/lib/api";
import type { Kv } from "@/lib/cache";
import { type AirState, createAirStore, savedCity } from "@/store/air";
import { type SettingsState, createSettingsStore } from "@/store/settings";
import { type TripState, createTripStore } from "@/store/trip";
import { notifyAlert } from "./notify";

const FALLBACK_API = "https://orhskhz6q9.execute-api.ap-south-1.amazonaws.com";

export const kv: Kv = AsyncStorage;
export const settings = createSettingsStore({ kv, defaultApiUrl: (Constants.expoConfig?.extra?.apiUrl as string | undefined) ?? FALLBACK_API });

/** Session hooks are filled in by the sign-in module (src/state/session.ts). */
export const auth: { getToken: () => Promise<string | null>; onUnauthorized: () => Promise<boolean> } = {
  getToken: async () => null,
  onUnauthorized: async () => false,
};

export const api = createApi({
  baseUrl: () => settings.getState().apiUrl,
  getToken: () => auth.getToken(),
  onUnauthorized: () => auth.onUnauthorized(),
});

export const air = createAirStore({ api, kv });
export const trips = createTripStore({ api, notify: notifyAlert });

export const useAir = <T,>(select: (s: AirState) => T): T => useStore(air, select);
export const useTrip = <T,>(select: (s: TripState) => T): T => useStore(trips, select);
export const useSettings = <T,>(select: (s: SettingsState) => T): T => useStore(settings, select);

let booted: Promise<void> | null = null;
/** Loads saved settings and the last city, then fetches its air. Safe to call more than once. */
export function boot(): Promise<void> {
  booted ??= (async () => {
    await settings.getState().load();
    // Sign-in restores in parallel with the first air fetch (imported lazily: auth depends on this module).
    void import("./auth").then((m) => m.restoreSession());
    await air.getState().setCity((await savedCity(kv)) ?? "delhi");
  })();
  return booted;
}
