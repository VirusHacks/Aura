/**
 * Our own call budget for every external data provider, kept well below each
 * provider's published limit so no amount of traffic, retries or redeploys can
 * get an API key throttled or revoked.
 *
 * - Each outbound request takes one unit from the provider's minute / hour / day
 *   windows. When a window is exhausted the call is refused locally (no request
 *   is sent) and the source drops out of that snapshot; the pipeline falls back
 *   to the other sources, then to the labelled model / What-if data.
 * - A 401 / 403 / 429 from a provider opens a cooldown: no calls to it until the
 *   cooldown ends (a bad or throttled key is not hammered).
 *
 * In AWS the counters live in DynamoDB (shared by every Lambda container); in
 * local development they live in memory.
 */
import type { LiveSourceId } from "../../types/live";
import type { FetchFn } from "./http";
import { SourceError } from "./http";

export interface Limits {
  perMinute: number;
  perHour: number;
  perDay: number;
}

/**
 * Our caps vs the providers' own limits:
 *   OpenAQ        60/min, 2,000/h (free key)  → ours 45/min, 600/h, 5,000/day   (one run ≈ 50 calls)
 *   data.gov.in   not published               → ours 4/min, 20/h, 200/day       (one run = 1 call)
 *   Open-Meteo    600/min, 10,000/day         → ours 10/min, 60/h, 800/day      (one run = 2 calls)
 *   NASA FIRMS    5,000 per 10 min            → ours 6/min, 30/h, 300/day       (one run = 2 calls)
 */
export const PROVIDER_LIMITS: Record<LiveSourceId, Limits> = {
  openaq: { perMinute: 45, perHour: 600, perDay: 5000 },
  cpcb: { perMinute: 4, perHour: 20, perDay: 200 },
  "open-meteo": { perMinute: 10, perHour: 60, perDay: 800 },
  firms: { perMinute: 6, perHour: 30, perDay: 300 },
};

/** How long to stop calling a provider after it rejects our key or throttles us. */
export const COOLDOWN_MS = { 401: 6 * 3600_000, 403: 6 * 3600_000, 429: 30 * 60_000 } as const;

export class BudgetExceededError extends SourceError {
  constructor(provider: LiveSourceId, window: string) {
    super(`local ${window} call limit reached for ${provider}; using fallback`);
    this.name = "BudgetExceededError";
  }
}

export interface CallBudget {
  /** True if one more call to `provider` is allowed now (and counts it). */
  take(provider: LiveSourceId, now: Date): Promise<{ ok: true } | { ok: false; window: string }>;
  /** Stop calling `provider` until `until`. */
  cooldown(provider: LiveSourceId, until: Date): Promise<void>;
}

export const windowKeys = (now: Date) => {
  const iso = now.toISOString(); // 2026-11-29T05:31:25.410Z
  return { minute: iso.slice(0, 16), hour: iso.slice(0, 13), day: iso.slice(0, 10) };
};

/** In-process budget (local development, tests). */
export class MemoryBudget implements CallBudget {
  private counts = new Map<string, number>();
  private cooling = new Map<LiveSourceId, number>();

  constructor(private readonly limits: Record<LiveSourceId, Limits> = PROVIDER_LIMITS) {}

  async take(provider: LiveSourceId, now: Date) {
    if ((this.cooling.get(provider) ?? 0) > now.getTime()) return { ok: false as const, window: "cooldown" };
    const k = windowKeys(now);
    const l = this.limits[provider];
    const checks: [string, string, number][] = [
      ["minute", `${provider}#m#${k.minute}`, l.perMinute],
      ["hour", `${provider}#h#${k.hour}`, l.perHour],
      ["day", `${provider}#d#${k.day}`, l.perDay],
    ];
    for (const [window, key, limit] of checks) if ((this.counts.get(key) ?? 0) >= limit) return { ok: false as const, window };
    for (const [, key] of checks) this.counts.set(key, (this.counts.get(key) ?? 0) + 1);
    // Drop windows that can no longer matter.
    if (this.counts.size > 500) for (const key of [...this.counts.keys()]) if (!key.endsWith(k.minute) && !key.endsWith(k.hour) && !key.endsWith(k.day)) this.counts.delete(key);
    return { ok: true as const };
  }

  async cooldown(provider: LiveSourceId, until: Date) {
    this.cooling.set(provider, until.getTime());
  }
}

/**
 * A fetch that charges every request to `provider`'s budget, refuses it locally
 * when the budget is spent, and opens a cooldown on 401 / 403 / 429.
 */
export function guardedFetch(provider: LiveSourceId, budget: CallBudget, fetchFn: FetchFn, clock: () => Date = () => new Date()): FetchFn {
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    const now = clock();
    const decision = await budget.take(provider, now);
    if (!decision.ok) throw new BudgetExceededError(provider, decision.window);
    const res = await fetchFn(input, init);
    const cooldownMs = COOLDOWN_MS[res.status as keyof typeof COOLDOWN_MS];
    if (cooldownMs) await budget.cooldown(provider, new Date(now.getTime() + cooldownMs));
    return res;
  }) as FetchFn;
}
