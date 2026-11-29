"use client";

import { createContext, use, useEffect, useMemo, useState, type ReactNode } from "react";
import { DEMO_DATASET } from "@/data/demo-zones";
import { demoReadings } from "@/lib/landing-data";
import { liveReadings } from "@/lib/live-data/readings";
import type { ZoneDataset, ZoneReading } from "@/types/air-quality";
import type { LiveSnapshot } from "@/types/live";

interface AirData {
  dataset: ZoneDataset;
  /** Live readings (CPCB / DPCC stations) once loaded; the bundled sample until then. */
  readings: ZoneReading[];
  /** The live snapshot, or null while loading / offline. */
  live: LiveSnapshot | null;
  /** True once live readings are on screen. */
  verified: boolean;
  /** Fixed sample readings for the scripted watch-journey replay (a product walkthrough, not live data). */
  journeyReadings: ZoneReading[];
}

const AirDataContext = createContext<AirData | null>(null);

/**
 * Renders on the server with the bundled sample (so the page is complete
 * without JavaScript), then swaps in the live snapshot from the same pipeline
 * the 3D map uses.
 */
export function AirDataProvider({ children }: { children: ReactNode }) {
  const [live, setLive] = useState<LiveSnapshot | null>(null);

  useEffect(() => {
    const ctrl = new AbortController();
    fetch("/api/air-quality/live", { signal: ctrl.signal })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
      .then((body: LiveSnapshot) => {
        if (body?.version === 1) setLive(body);
      })
      .catch(() => {
        // Stay on the bundled sample; sections say so.
      });
    return () => ctrl.abort();
  }, []);

  const value = useMemo(() => {
    const sample = demoReadings(DEMO_DATASET);
    return {
      dataset: DEMO_DATASET,
      readings: live ? liveReadings(DEMO_DATASET, live, "traffic-haze") : sample,
      live,
      verified: live !== null,
      journeyReadings: sample,
    };
  }, [live]);
  return <AirDataContext value={value}>{children}</AirDataContext>;
}

export function useAirData(): AirData {
  const ctx = use(AirDataContext);
  if (!ctx) throw new Error("useAirData must be used inside <AirDataProvider>");
  return ctx;
}
