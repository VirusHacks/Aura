/** Appearance and (in development builds) which API server the app talks to. */
import { createStore } from "zustand/vanilla";
import type { Kv } from "@/lib/cache";

export type Appearance = "system" | "light" | "dark";

export interface SettingsState {
  appearance: Appearance;
  /** The API in use: the override when set, else the built-in default. */
  apiUrl: string;
  apiOverride: string | null;
  load(): Promise<void>;
  setAppearance(a: Appearance): Promise<void>;
  setApiOverride(url: string | null): Promise<void>;
}

const KEY = "aura.settings";
const clean = (url: string | null) => (url && url.trim() ? url.trim().replace(/\/+$/, "") : null);

export function createSettingsStore(deps: { kv: Kv; defaultApiUrl: string }) {
  const defaultApi = clean(deps.defaultApiUrl)!;
  return createStore<SettingsState>()((set, get) => {
    const save = () => deps.kv.setItem(KEY, JSON.stringify({ appearance: get().appearance, apiOverride: get().apiOverride }));
    return {
      appearance: "system",
      apiUrl: defaultApi,
      apiOverride: null,
      async load() {
        try {
          const raw = JSON.parse((await deps.kv.getItem(KEY)) ?? "{}") as { appearance?: Appearance; apiOverride?: string | null };
          const apiOverride = clean(raw.apiOverride ?? null);
          set({
            appearance: raw.appearance === "light" || raw.appearance === "dark" ? raw.appearance : "system",
            apiOverride,
            apiUrl: apiOverride ?? defaultApi,
          });
        } catch {
          // Corrupt settings: keep the defaults.
        }
      },
      async setAppearance(appearance) {
        set({ appearance });
        await save();
      },
      async setApiOverride(url) {
        const apiOverride = clean(url);
        set({ apiOverride, apiUrl: apiOverride ?? defaultApi });
        await save();
      },
    };
  });
}
