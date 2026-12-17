/** The last snapshot per city, kept on the device so the app works offline. */
import type { CityId } from "@aura/lib/cities/registry";
import type { LiveSnapshot } from "@aura/types/live";

/** The subset of AsyncStorage the app uses (an in-memory one in tests). */
export interface Kv {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

export function memoryKv(): Kv {
  const m = new Map<string, string>();
  return {
    getItem: async (k) => m.get(k) ?? null,
    setItem: async (k, v) => void m.set(k, v),
    removeItem: async (k) => void m.delete(k),
  };
}

const key = (city: CityId) => `aura.snapshot.${city}`;

export async function saveSnapshot(kv: Kv, snapshot: LiveSnapshot): Promise<void> {
  await kv.setItem(key(snapshot.city as CityId), JSON.stringify(snapshot));
}

export async function loadSnapshot(kv: Kv, city: CityId): Promise<LiveSnapshot | null> {
  try {
    const raw = await kv.getItem(key(city));
    const s = raw ? (JSON.parse(raw) as LiveSnapshot) : null;
    return s && s.city === city ? s : null;
  } catch {
    return null;
  }
}
