import { describe, expect, it } from "vitest";
import { createApi } from "@/lib/api";
import { memoryKv } from "@/lib/cache";
import { NOW, fakeFetch, snapshot, zoneValue } from "@/lib/testing";
import { createAirStore } from "./air";

const BASE = "https://api.example";
const history = { points: [], hours: 24 };

describe("air store", () => {
  it("loads the selected city and remembers the snapshot for offline use", async () => {
    const kv = memoryKv();
    const f = fakeFetch({ "/v1/air/live?city=delhi": [200, snapshot("delhi", [zoneValue("z-cc", 260)])], "/v1/air/history?city=delhi&hours=24": [200, history] });
    const store = createAirStore({ api: createApi({ baseUrl: BASE, fetchFn: f.fn }), kv, now: () => NOW });
    await store.getState().refresh();
    expect(store.getState().view?.status).toBe("LIVE");

    const offline = fakeFetch({});
    const again = createAirStore({ api: createApi({ baseUrl: BASE, fetchFn: offline.fn }), kv, now: () => NOW });
    await again.getState().refresh();
    expect(again.getState().view?.status).toBe("CACHED");
    expect(again.getState().view?.zones.find((z) => z.id === "z-cc")?.aqi).toBe(260);
  });

  it("shows UNAVAILABLE with an error, not a spinner, when the first launch is offline", async () => {
    const never = (() => Promise.reject(new TypeError("Network request failed"))) as unknown as typeof fetch;
    const store = createAirStore({ api: createApi({ baseUrl: BASE, fetchFn: never }), kv: memoryKv(), now: () => NOW });
    await store.getState().refresh();
    const s = store.getState();
    expect(s.loading).toBe(false);
    expect(s.view?.status).toBe("UNAVAILABLE");
    expect(s.error).toMatch(/reach Aura/i);
  });

  it("ignores a late answer for a city that is no longer selected", async () => {
    let release: (r: Response) => void = () => undefined;
    const slowDelhi = new Promise<Response>((r) => (release = r));
    const fn = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("live?city=delhi")) return slowDelhi;
      if (url.includes("live?city=mumbai")) return new Response(JSON.stringify(snapshot("mumbai", [zoneValue("mum-colaba", 150)])), { status: 200 });
      return new Response(JSON.stringify(history), { status: 200 });
    }) as typeof fetch;
    const store = createAirStore({ api: createApi({ baseUrl: BASE, fetchFn: fn }), kv: memoryKv(), now: () => NOW });
    const first = store.getState().refresh();
    await store.getState().setCity("mumbai");
    release(new Response(JSON.stringify(snapshot("delhi", [zoneValue("z-cc", 400)])), { status: 200 }));
    await first;
    const s = store.getState();
    expect(s.city).toBe("mumbai");
    expect(s.view?.city).toBe("mumbai");
    expect(s.view?.zones.find((z) => z.id === "mum-colaba")?.aqi).toBe(150);
  });
});
