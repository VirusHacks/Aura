import { describe, expect, it } from "vitest";
import { BudgetExceededError, MemoryBudget, PROVIDER_LIMITS, guardedFetch } from "./budget";
import { buildLiveSnapshot } from "./snapshot";

const T = new Date("2026-11-29T05:00:00Z");
const ok = (async () => new Response("{}", { status: 200 })) as typeof fetch;

describe("provider call budget", () => {
  it("stays under each provider's published limit", () => {
    expect(PROVIDER_LIMITS.openaq.perMinute).toBeLessThan(60);
    expect(PROVIDER_LIMITS.openaq.perHour).toBeLessThan(2000);
    expect(PROVIDER_LIMITS["open-meteo"].perDay).toBeLessThan(10_000);
    expect(PROVIDER_LIMITS.firms.perMinute * 10).toBeLessThan(5000);
  });

  it("refuses calls locally once a window is spent, without sending the request", async () => {
    const budget = new MemoryBudget({ ...PROVIDER_LIMITS, cpcb: { perMinute: 2, perHour: 10, perDay: 10 } });
    let sent = 0;
    const f = guardedFetch("cpcb", budget, (async () => (sent++, new Response("{}"))) as typeof fetch, () => T);
    await f("https://x");
    await f("https://x");
    await expect(f("https://x")).rejects.toBeInstanceOf(BudgetExceededError);
    expect(sent).toBe(2);
    // The next minute has a fresh minute window.
    const later = guardedFetch("cpcb", budget, ok, () => new Date(T.getTime() + 61_000));
    await expect(later("https://x")).resolves.toBeInstanceOf(Response);
  });

  it("enforces the hour and day windows too", async () => {
    const budget = new MemoryBudget({ ...PROVIDER_LIMITS, firms: { perMinute: 100, perHour: 3, perDay: 100 } });
    const f = guardedFetch("firms", budget, ok, () => T);
    for (let i = 0; i < 3; i++) await f("https://x");
    await expect(f("https://x")).rejects.toThrow(/hour call limit/);
  });

  it("stops calling a provider that throttles us (429) or rejects the key (401)", async () => {
    const budget = new MemoryBudget();
    let sent = 0;
    const throttled = guardedFetch("openaq", budget, (async () => (sent++, new Response("", { status: 429 }))) as typeof fetch, () => T);
    await throttled("https://x");
    await expect(throttled("https://x")).rejects.toThrow(/cooldown/);
    expect(sent).toBe(1);
    const after = guardedFetch("openaq", budget, ok, () => new Date(T.getTime() + 31 * 60_000));
    await expect(after("https://x")).resolves.toBeInstanceOf(Response);
  });

  it("falls back to the other sources when a provider's budget is spent", async () => {
    const budget = new MemoryBudget({ ...PROVIDER_LIMITS, cpcb: { perMinute: 0, perHour: 0, perDay: 0 } });
    const cams = {
      current: { time: "2026-11-29T05:00", pm2_5: 150, pm10: 260 },
      hourly: { time: ["2026-11-29T05:00"], pm2_5: [150], pm10: [260] },
    };
    const fetchFn = (async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes("air-quality-api")) return new Response(JSON.stringify([cams, cams]));
      if (url.includes("api.open-meteo.com")) return new Response(JSON.stringify({ current: { time: "2026-11-29T05:00", temperature_2m: 18, wind_speed_10m: 1, wind_direction_10m: 300 } }));
      throw new Error(`unexpected request ${url}`);
    }) as typeof fetch;
    const snap = await buildLiveSnapshot({
      keys: { dataGovIn: "k" },
      pipeline: "local",
      fetchFn,
      budget,
      now: T,
      zones: [
        { id: "z-cp", geo: { lat: 28.6315, lon: 77.2167 } },
        { id: "z-an", geo: { lat: 28.6469, lon: 77.316 } },
      ],
    });
    expect(snap.sources.find((s) => s.id === "cpcb")).toMatchObject({ ok: false });
    expect(snap.sources.find((s) => s.id === "cpcb")!.error).toMatch(/call limit reached/);
    expect(snap.zones.every((z) => z.kind === "modelled")).toBe(true);
  });
});
