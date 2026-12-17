import { describe, expect, it } from "vitest";
import type { PollutionAlert, TripStatusResponse } from "@aura/types/api";
import { createApi } from "@/lib/api";
import { NOW } from "@/lib/testing";
import { shouldSend } from "@/lib/trip";
import { createTripStore } from "./trip";

const BASE = "https://api.example";

const trip = (over: Partial<TripStatusResponse> = {}): TripStatusResponse =>
  ({ tripId: "t-1", city: "mumbai", phase: "active", destinationZoneId: "mum-bandra", currentZoneId: "mum-colaba", plannedZoneIds: ["mum-colaba", "mum-bandra"], alerts: [], ...over }) as unknown as TripStatusResponse;
const alert = (id: string): PollutionAlert => ({ id, alertId: id, zoneId: "mum-colaba", zoneName: "Colaba", aqi: 260, kind: "entered-zone" }) as unknown as PollutionAlert;

/** A fake server: records requests, answers from a handler. */
function server(handle: (method: string, path: string, body: unknown) => [number, unknown]) {
  const calls: { method: string; path: string; body: unknown; headers: Headers }[] = [];
  const fn = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = String(input).replace(BASE, "");
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    const method = init?.method ?? "GET";
    calls.push({ method, path, body, headers: new Headers(init?.headers) });
    const [status, json] = handle(method, path, body);
    return new Response(JSON.stringify(json), { status });
  }) as typeof fetch;
  return { api: createApi({ baseUrl: BASE, fetchFn: fn, getToken: async () => "tok" }), calls };
}

describe("trip location cadence", () => {
  const here = { lat: 18.9067, lon: 72.8147 };
  it("sends the first fix, then every 30 s or 75 m", () => {
    expect(shouldSend(null, NOW.getTime(), here)).toBe(true);
    const last = { at: NOW.getTime(), geo: here };
    expect(shouldSend(last, NOW.getTime() + 10_000, here)).toBe(false);
    expect(shouldSend(last, NOW.getTime() + 30_000, here)).toBe(true);
    expect(shouldSend(last, NOW.getTime() + 5_000, { lat: here.lat + 0.001, lon: here.lon })).toBe(true); // ~111 m
  });
});

describe("trip store", () => {
  it("restores the active trip after the app was closed", async () => {
    const s = server((_m, p) => (p === "/v1/trips/active" ? [200, { trip: trip() }] : [404, {}]));
    const store = createTripStore({ api: s.api, notify: async () => undefined, now: () => NOW });
    await store.getState().restore();
    expect(store.getState().trip?.tripId).toBe("t-1");

    const none = server(() => [200, { trip: null }]);
    const empty = createTripStore({ api: none.api, notify: async () => undefined, now: () => NOW });
    await empty.getState().restore();
    expect(empty.getState().trip).toBeNull();
  });

  it("starts a trip in the chosen city from the GPS fix and raises the alert it returns", async () => {
    const notified: string[] = [];
    const s = server((m, p) => (m === "POST" && p === "/v1/trips" ? [201, { trip: trip(), evaluation: { reading: null }, alert: alert("a-1") }] : [404, {}]));
    const store = createTripStore({ api: s.api, notify: async (a) => void notified.push(a.id), now: () => NOW });
    await store.getState().start({ city: "mumbai", destinationZoneId: "mum-bandra", fix: { lat: 18.9067, lon: 72.8147 } });
    const call = s.calls[0];
    expect(call.body).toMatchObject({ city: "mumbai", destinationZoneId: "mum-bandra", mode: "walk", source: "live", origin: { geo: { lat: 18.9067, lon: 72.8147 }, simulated: false } });
    expect(call.headers.get("idempotency-key")).toBeTruthy();
    expect(store.getState().trip?.tripId).toBe("t-1");
    expect(notified).toEqual(["a-1"]);
  });

  it("reports positions at the trip cadence and notifies each alert once", async () => {
    const notified: string[] = [];
    let clock = NOW.getTime();
    const s = server((m, p) => (m === "POST" && p === "/v1/trips/t-1/events" ? [200, { tripPhase: "active", evaluation: { reading: null }, alert: alert("a-2") }] : [200, { trip: trip() }]));
    const store = createTripStore({ api: s.api, notify: async (a) => void notified.push(a.id), now: () => new Date(clock) });
    await store.getState().restore();
    const geo = { lat: 18.9067, lon: 72.8147 };
    await store.getState().onFix(geo);
    clock += 5_000;
    await store.getState().onFix(geo); // too soon, same place
    clock += 40_000;
    await store.getState().onFix(geo);
    expect(s.calls.filter((c) => c.path === "/v1/trips/t-1/events")).toHaveLength(2);
    expect(notified).toEqual(["a-2"]);
  });

  it("compares routes from the current zone and explains a 503", async () => {
    const s = server((m, p) => {
      if (p === "/v1/trips/active") return [200, { trip: trip() }];
      if (p === "/v1/routes/compare") return [503, { error: "No fresh readings to compare routes" }];
      return [404, {}];
    });
    const store = createTripStore({ api: s.api, notify: async () => undefined, now: () => NOW });
    await store.getState().restore();
    await store.getState().compareRoutes();
    expect(s.calls.at(-1)!.body).toMatchObject({ fromZoneId: "mum-colaba", toZoneId: "mum-bandra", tripId: "t-1", mode: "walk" });
    expect(store.getState().comparison).toBeNull();
    expect(store.getState().error).toBe("No fresh readings to compare routes");
  });
});
