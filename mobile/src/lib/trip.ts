/** Trip helpers: when to report a position, and ids for trips and retries. */
import { distanceKm } from "@aura/lib/geo";
import type { GeoPoint } from "@aura/types/api";

export const SEND_EVERY_MS = 30_000;
export const SEND_EVERY_M = 75;

/** Report the first fix, then every 30 s or after 75 m, whichever comes first. */
export function shouldSend(last: { at: number; geo: GeoPoint } | null, now: number, geo: GeoPoint): boolean {
  if (!last) return true;
  return now - last.at >= SEND_EVERY_MS || distanceKm(last.geo, geo) * 1000 >= SEND_EVERY_M;
}

/** A short random id (trip ids, Idempotency-Key). Not secret: uniqueness is all that matters. */
export function newId(prefix: string): string {
  const rand = Array.from({ length: 16 }, () => "abcdefghijklmnopqrstuvwxyz0123456789"[Math.floor(Math.random() * 36)]).join("");
  return `${prefix}-${Date.now().toString(36)}-${rand}`;
}
