/**
 * The commute: start a trip from where you are to a destination zone, report
 * positions at the trip cadence, raise each alert once, compare and take a
 * cleaner route, and restore the trip if the app was closed.
 */
import { createStore } from "zustand/vanilla";
import type { CityId } from "@aura/lib/cities/registry";
import type { Evaluation, GeoPoint, OperationResult, PollutionAlert, RouteAlternative, RouteComparison, TripStatusResponse } from "@aura/types/api";
import { type Api, ApiError } from "@/lib/api";
import { newId, shouldSend } from "@/lib/trip";

export interface TripState {
  trip: TripStatusResponse | null;
  evaluation: Evaluation | null;
  comparison: RouteComparison | null;
  busy: boolean;
  error: string | null;
  restore(): Promise<void>;
  start(input: { city: CityId; destinationZoneId: string; fix: GeoPoint | null }): Promise<void>;
  onFix(geo: GeoPoint, accuracyMeters?: number | null): Promise<void>;
  pause(): Promise<void>;
  resume(): Promise<void>;
  end(): Promise<void>;
  compareRoutes(): Promise<void>;
  takeRoute(alternative: RouteAlternative): Promise<void>;
  dismissComparison(): void;
}

export function createTripStore(deps: { api: Api; notify: (alert: PollutionAlert) => Promise<void>; now?: () => Date }) {
  const now = deps.now ?? (() => new Date());
  const notified = new Set<string>();
  let lastSent: { at: number; geo: GeoPoint } | null = null;

  return createStore<TripState>()((set, get) => {
    const fail = (err: unknown) => set({ busy: false, error: err instanceof ApiError ? err.message : "Something went wrong. Try again." });

    /** Fold an API result into state and raise any new alert. */
    async function apply(r: OperationResult) {
      if (r.trip) set({ trip: r.trip });
      else if (r.tripPhase && get().trip) set({ trip: { ...get().trip!, phase: r.tripPhase, plannedZoneIds: r.plannedZoneIds ?? get().trip!.plannedZoneIds } });
      if (r.evaluation !== undefined) set({ evaluation: r.evaluation });
      const alert = r.alert ?? r.evaluation?.alert ?? null;
      if (alert && !notified.has(alert.id)) {
        notified.add(alert.id);
        await deps.notify(alert);
      }
    }

    async function command(type: "pause" | "resume" | "end") {
      const t = get().trip;
      if (!t) return;
      set({ busy: true, error: null });
      try {
        await apply(await deps.api.tripEvent(t.tripId, { type, at: now().toISOString() }));
        if (type === "end") set({ trip: null, evaluation: null, comparison: null });
        set({ busy: false });
      } catch (err) {
        fail(err);
      }
    }

    return {
      trip: null,
      evaluation: null,
      comparison: null,
      busy: false,
      error: null,
      async restore() {
        try {
          const trip = await deps.api.activeTrip();
          set({ trip, evaluation: trip?.lastEvaluation ?? null, error: null });
          for (const a of trip?.alerts ?? []) notified.add(a.id);
        } catch (err) {
          if (!(err instanceof ApiError && err.status === 401)) fail(err);
        }
      },
      async start({ city, destinationZoneId, fix }) {
        set({ busy: true, error: null, comparison: null });
        lastSent = fix ? { at: now().getTime(), geo: fix } : null;
        try {
          const r = await deps.api.startTrip({
            tripId: newId("trip"),
            startedAt: now().toISOString(),
            city,
            mode: "walk",
            source: "live",
            destinationZoneId,
            origin: fix ? { geo: fix, simulated: false } : null,
          });
          await apply(r);
          set({ busy: false });
        } catch (err) {
          fail(err);
        }
      },
      async onFix(geo, accuracyMeters = null) {
        const t = get().trip;
        if (!t || t.phase !== "active") return;
        const at = now().getTime();
        if (!shouldSend(lastSent, at, geo)) return;
        lastSent = { at, geo };
        try {
          await apply(await deps.api.tripEvent(t.tripId, { type: "location", at: new Date(at).toISOString(), location: { geo, simulated: false, accuracyMeters } }));
          set({ error: null });
        } catch (err) {
          // Outside coverage etc.: say so, keep the trip.
          fail(err);
        }
      },
      pause: () => command("pause"),
      resume: () => command("resume"),
      end: () => command("end"),
      async compareRoutes() {
        const t = get().trip;
        if (!t?.currentZoneId || !t.destinationZoneId) return;
        set({ busy: true, error: null });
        try {
          const comparison = await deps.api.compareRoutes({ fromZoneId: t.currentZoneId, toZoneId: t.destinationZoneId, mode: "walk", plannedZoneIds: t.plannedZoneIds, tripId: t.tripId });
          set({ comparison, busy: false });
        } catch (err) {
          set({ comparison: null });
          fail(err);
        }
      },
      async takeRoute(alt) {
        const t = get().trip;
        if (!t) return;
        set({ busy: true, error: null });
        try {
          await apply(await deps.api.chooseRoute(t.tripId, { choice: "alternative", routeId: alt.routeId, zoneIds: alt.zoneIds, geometry: alt.geometry, provider: alt.provider }));
          set({ comparison: null, busy: false });
        } catch (err) {
          fail(err);
        }
      },
      dismissComparison: () => set({ comparison: null }),
    };
  });
}
