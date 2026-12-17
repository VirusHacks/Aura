/**
 * The Aura API client. Same routes and error shape as the website and the
 * watch; identifies itself as the Android app. Signed-in calls carry the
 * Cognito access token and refresh it once on 401.
 */
import type { CityId } from "@aura/lib/cities/registry";
import type { AlertPreferences, ClientConfig, GeoPoint, OperationResult, RouteComparison, TravelMode, TripStatusResponse } from "@aura/types/api";
import type { LiveHistoryPoint, LiveSnapshot } from "@aura/types/live";
import { newId } from "./trip";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code?: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export const OFFLINE_MESSAGE = "Can't reach Aura. Check your connection and try again.";

export interface ApiOptions {
  /** The server, or a getter so a development build can switch servers at run time. */
  baseUrl: string | (() => string);
  fetchFn?: typeof fetch;
  /** Current access token, or null when signed out. */
  getToken?: () => Promise<string | null>;
  /** Called once on 401: refresh the session; true to retry the request. */
  onUnauthorized?: () => Promise<boolean>;
  timeoutMs?: number;
}

export type Api = ReturnType<typeof createApi>;

export function createApi(opts: ApiOptions) {
  const base = () => (typeof opts.baseUrl === "function" ? opts.baseUrl() : opts.baseUrl).replace(/\/+$/, "");
  const fetchFn = opts.fetchFn ?? fetch;
  const timeoutMs = opts.timeoutMs ?? 15_000;

  /**
   * One attempt. The token lookup and the request share one deadline, raced
   * from the start (so a timeout is never an unhandled rejection). Public
   * calls never wait for a token: refreshing a session itself needs a public
   * call (client-config), and waiting there would deadlock.
   */
  function once(method: string, path: string, body: unknown, headers: Record<string, string>, anonymous: boolean): Promise<Response> {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        controller.abort();
        reject(new ApiError(0, OFFLINE_MESSAGE));
      }, timeoutMs);
    });
    const attempt = (async () => {
      const token = anonymous ? null : await opts.getToken?.();
      return fetchFn(`${base()}${path}`, {
        method,
        headers: {
          accept: "application/json",
          "x-aeroscope-client": "android",
          ...(body === undefined ? {} : { "content-type": "application/json" }),
          ...(token ? { authorization: `Bearer ${token}` } : {}),
          ...headers,
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: controller.signal,
      });
    })();
    return Promise.race([attempt, timeout])
      .catch((err) => {
        throw err instanceof ApiError ? err : new ApiError(0, OFFLINE_MESSAGE);
      })
      .finally(() => clearTimeout(timer));
  }

  async function request<T>(method: string, path: string, body?: unknown, headers: Record<string, string> = {}, { anonymous = false } = {}): Promise<T> {
    let res = await once(method, path, body, headers, anonymous);
    if (res.status === 401 && !anonymous && opts.onUnauthorized && (await opts.onUnauthorized())) res = await once(method, path, body, headers, anonymous);
    const text = await res.text();
    let json: unknown = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }
    if (!res.ok) {
      const e = (json ?? {}) as { error?: string; code?: string };
      throw new ApiError(res.status, e.error ?? `Request failed (${res.status})`, e.code);
    }
    return json as T;
  }

  /** Public data: no token, ever. */
  const pub = <T,>(path: string) => request<T>("GET", path, undefined, {}, { anonymous: true });

  /** POSTs that change state carry an Idempotency-Key, so a retried request is not applied twice. */
  const post = <T,>(path: string, body: unknown) => request<T>("POST", path, body, { "idempotency-key": newId("k") });

  return {
    request,
    activeTrip: async () => (await request<{ trip: TripStatusResponse | null }>("GET", "/v1/trips/active")).trip,
    startTrip: (body: { tripId: string; startedAt: string; city: CityId; mode: TravelMode; source: "live"; destinationZoneId: string; origin: { geo: GeoPoint; simulated: false } | null }) =>
      post<OperationResult>("/v1/trips", body),
    tripEvent: (tripId: string, body: { type: "location" | "pause" | "resume" | "end"; at: string; location?: { geo: GeoPoint; simulated: false; accuracyMeters?: number | null } }) =>
      post<OperationResult>(`/v1/trips/${tripId}/events`, body),
    compareRoutes: (body: { fromZoneId: string; toZoneId: string; mode: TravelMode; plannedZoneIds: string[]; tripId: string }) => post<RouteComparison>("/v1/routes/compare", body),
    chooseRoute: (tripId: string, body: { choice: "alternative" | "current"; routeId: string; zoneIds: string[]; geometry?: [number, number][]; provider?: string; alertId?: string | null }) =>
      post<OperationResult>(`/v1/trips/${tripId}/route`, body),
    preferences: () => request<AlertPreferences>("GET", "/v1/preferences"),
    savePreferences: (prefs: Partial<AlertPreferences>) => request<AlertPreferences>("PUT", "/v1/preferences", { ...prefs, updatedAt: new Date().toISOString() }),
    registerDevice: (deviceId: string, body: { token: string; platform: "android"; environment: "production" }) => request<unknown>("PUT", `/v1/devices/${deviceId}`, body),
    clientConfig: () => pub<ClientConfig>("/v1/client-config"),
    live: (city: CityId) => pub<LiveSnapshot>(`/v1/air/live?city=${city}`),
    history: async (city: CityId, hours: number) => (await pub<{ points: LiveHistoryPoint[] }>(`/v1/air/history?city=${city}&hours=${hours}`)).points,
  };
}
