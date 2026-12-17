/**
 * Foreground location, shared by the Air and Commute tabs. Asking is explicit:
 * the Air tab asks once on first open; a refusal is remembered by the system
 * and the app falls back to the city centre.
 */
import * as Location from "expo-location";
import { useStore } from "zustand";
import { createStore } from "zustand/vanilla";
import type { GeoPoint } from "@aura/types/api";

export type Permission = "unknown" | "granted" | "denied";

interface LocationState {
  permission: Permission;
  fix: GeoPoint | null;
  /** Reads permission without asking, and the last fix if allowed. */
  check(): Promise<void>;
  /** Asks for permission (system dialog) and takes a fresh fix. */
  request(): Promise<void>;
  /** A fresh fix when permitted. */
  locate(): Promise<GeoPoint | null>;
}

export const location = createStore<LocationState>()((set, get) => ({
  permission: "unknown",
  fix: null,
  async check() {
    const p = await Location.getForegroundPermissionsAsync();
    set({ permission: p.granted ? "granted" : p.canAskAgain ? "unknown" : "denied" });
    if (p.granted) {
      const last = await Location.getLastKnownPositionAsync().catch(() => null);
      if (last) set({ fix: { lat: last.coords.latitude, lon: last.coords.longitude } });
      void get().locate();
    }
  },
  async request() {
    const p = await Location.requestForegroundPermissionsAsync();
    set({ permission: p.granted ? "granted" : "denied" });
    if (p.granted) await get().locate();
  },
  async locate() {
    if (get().permission !== "granted") return null;
    try {
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High, mayShowUserSettingsDialog: false });
      const fix = { lat: pos.coords.latitude, lon: pos.coords.longitude };
      set({ fix });
      return fix;
    } catch {
      return get().fix;
    }
  },
}));

export const useLocation = <T,>(select: (s: LocationState) => T): T => useStore(location, select);
