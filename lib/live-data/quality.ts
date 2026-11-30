/**
 * Quality gates for live observations. CPCB's real-time feed is published
 * without QA/QC, so obviously broken values (negatives, sensor sentinels such as
 * 999.99, stale readings) are dropped before they can reach a commuter.
 */


/** PM concentrations (µg/m³) outside this range are sensor faults (999 / 999.99 are common fault sentinels). */
export function plausiblePm(v: number): boolean {
  return Number.isFinite(v) && v > 0 && v < 999;
}

/** Observations older than this are not used as "current" measurements. */
export const MAX_OBSERVATION_AGE_MS = 3 * 3600_000;

export function isFresh(observedAt: string, now: Date): boolean {
  const t = Date.parse(observedAt);
  return Number.isFinite(t) && now.getTime() - t <= MAX_OBSERVATION_AGE_MS && t - now.getTime() <= 15 * 60_000;
}
