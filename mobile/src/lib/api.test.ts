import { describe, expect, it } from "vitest";
import { ApiError, createApi } from "./api";
import { fakeFetch, snapshot, zoneValue } from "./testing";

const BASE = "https://api.example";

describe("api", () => {
  it("asks for the city's live snapshot and history", async () => {
    const snap = snapshot("mumbai", [zoneValue("mum-colaba", 120)]);
    const f = fakeFetch({ "/v1/air/live?city=mumbai": [200, snap], "/v1/air/history?city=mumbai&hours=24": [200, { points: [], hours: 24 }] });
    const api = createApi({ baseUrl: BASE + "/", fetchFn: f.fn });
    expect(await api.live("mumbai")).toEqual(snap);
    expect(await api.history("mumbai", 24)).toEqual([]);
    expect(f.calls[0].url).toBe(`${BASE}/v1/air/live?city=mumbai`);
    expect(new Headers(f.calls[0].init?.headers).get("x-aeroscope-client")).toBe("android");
  });

  it("turns an error response into an ApiError with the server's message", async () => {
    const f = fakeFetch({ "/v1/air/live?city=mumbai": [503, { error: "No live snapshot for mumbai yet", code: "unavailable" }] });
    const err = await createApi({ baseUrl: BASE, fetchFn: f.fn }).live("mumbai").catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 503, message: "No live snapshot for mumbai yet" });
  });

  it("times out as status 0 with a connection message", async () => {
    const never = (() => new Promise<never>(() => undefined)) as unknown as typeof fetch;
    const err = await createApi({ baseUrl: BASE, fetchFn: never, timeoutMs: 20 }).live("delhi").catch((e) => e);
    expect(err).toMatchObject({ status: 0 });
    expect(err.message).toMatch(/connection/i);
  });

  it("sends the bearer token and refreshes once on 401", async () => {
    let token = "old";
    let calls = 0;
    const fn = (async (_url: RequestInfo | URL, init?: RequestInit) => {
      calls++;
      const auth = new Headers(init?.headers).get("authorization");
      return auth === "Bearer new" ? new Response(JSON.stringify({ ok: true }), { status: 200 }) : new Response(JSON.stringify({ error: "Sign in required" }), { status: 401 });
    }) as typeof fetch;
    const api = createApi({
      baseUrl: BASE,
      fetchFn: fn,
      getToken: async () => token,
      onUnauthorized: async () => {
        token = "new";
        return true;
      },
    });
    expect(await api.request("GET", "/v1/preferences")).toEqual({ ok: true });
    expect(calls).toBe(2);
  });

  it("gives up after one refresh", async () => {
    const fn = (async () => new Response(JSON.stringify({ error: "Sign in required" }), { status: 401 })) as unknown as typeof fetch;
    let refreshes = 0;
    const api = createApi({ baseUrl: BASE, fetchFn: fn, getToken: async () => "t", onUnauthorized: async () => (refreshes++, true) });
    await expect(api.request("GET", "/v1/preferences")).rejects.toMatchObject({ status: 401 });
    expect(refreshes).toBe(1);
  });

  it("never waits for a sign-in token on public data (no deadlock while the session refreshes)", async () => {
    const snap = snapshot("delhi", [zoneValue("z-cc", 200)]);
    const f = fakeFetch({ "/v1/air/live?city=delhi": [200, snap], "/v1/client-config": [200, { region: "ap-south-1" }] });
    const stuck = () => new Promise<string | null>(() => undefined);
    const api = createApi({ baseUrl: BASE, fetchFn: f.fn, getToken: stuck, timeoutMs: 50 });
    expect(await api.live("delhi")).toEqual(snap);
    expect(await api.clientConfig()).toEqual({ region: "ap-south-1" });
    expect(new Headers(f.calls[0].init?.headers).get("authorization")).toBeNull();
  });

  it("reports a slow token lookup as a timeout without an unhandled rejection", async () => {
    const slowToken = () => new Promise<string | null>((r) => setTimeout(() => r("t"), 100));
    const api = createApi({ baseUrl: BASE, fetchFn: fakeFetch({}).fn, getToken: slowToken, timeoutMs: 20 });
    await expect(api.request("GET", "/v1/preferences")).rejects.toMatchObject({ status: 0 });
    await new Promise((r) => setTimeout(r, 150)); // an unhandled rejection would fail the run here
  });
});
