"use client";

import { useEffect, useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import { mumbaiToWorld } from "@/lib/cities/mumbai-bounds";
import { useMumbaiStore } from "@/store/mumbai-store";
import { setGeoIndex } from "../../mumbai/navigation";
import type { MumbaiAssets } from "./assets";
import { Clouds, Lighting, Rain, Wind } from "./Atmosphere";
import { Buildings } from "./Buildings";
import { Interaction, LabelProjector, MumbaiCamera } from "./Controls";
import { cameraState } from "./camera-state";
import { groundY } from "./geo";
import { setAnchors } from "./labels";
import { Land } from "./Land";
import { Landmarks } from "./Landmarks";
import { Life } from "./Life";
import { FireMarkers, SelectionRing, StationPins } from "./Markers";
import { Networks } from "./Networks";
import { bindAssets, shared, writeZoneData } from "./shaders";

export interface MumbaiQuality {
  mobile: boolean;
  traffic: number;
}

/** Keeps the heatmap texture and label anchors in step with the store. */
function DataBridge({ assets }: { assets: MumbaiAssets }) {
  const zones = useMumbaiStore((s) => s.zones);
  const metric = useMumbaiStore((s) => s.metric);
  const selection = useMumbaiStore((s) => s.selection);
  const hover = useMumbaiStore((s) => s.hoverZone);
  const layers = useMumbaiStore((s) => s.layers);
  const live = useMumbaiStore((s) => s.live);
  const order = useMemo(() => assets.zones.zones.map((z) => z.id), [assets]);

  useEffect(() => {
    setGeoIndex({ zones: assets.zones.zones, landmarks: assets.landmarks.landmarks, world: assets.meta.world, groundAt: (x, z) => groundY(assets.terrain, x, z) });
  }, [assets]);

  useEffect(() => {
    writeZoneData(order, zones, metric, selection?.kind === "zone" ? selection.id : null, hover);
  }, [order, zones, metric, selection, hover]);

  useEffect(() => {
    shared.uBounds.value = layers.boundaries ? 1 : 0;
  }, [layers.boundaries]);

  // The air-quality wash is strongest at city scale and thins at street level,
  // so parks, roads and land use stay readable up close.
  useFrame(() => {
    const d = cameraState.distance;
    const k = Math.min(1, Math.max(0, (d - 120) / 1400));
    const target = layers.heatmap ? 0.28 + 0.34 * k * k * (3 - 2 * k) : 0;
    shared.uHeat.value += (target - shared.uHeat.value) * 0.15;
  });

  useEffect(() => {
    setAnchors(
      "zone",
      layers.labels
        ? assets.zones.zones.map((z) => ({ id: z.id, kind: "zone" as const, x: z.anchor[0], y: z.labelY + 1, z: z.anchor[1], priority: 10 + z.areaKm2, minDist: 60, maxDist: 4800 }))
        : [],
    );
    setAnchors(
      "landmark",
      layers.labels
        ? assets.landmarks.landmarks.map((l) => ({ id: l.id, kind: "landmark" as const, x: l.at[0], y: l.y + 6, z: l.at[1], priority: 100, minDist: 20, maxDist: 1600 }))
        : [],
    );
  }, [assets, layers.labels]);

  useEffect(() => {
    const stations = layers.stations && live ? live.stations : [];
    setAnchors(
      "station",
      stations.map((s) => {
        const [x, z] = mumbaiToWorld(s.lat, s.lon);
        return { id: s.id, kind: "station" as const, x, y: groundY(assets.terrain, x, z) + 6, z, priority: 60, minDist: 20, maxDist: 2600 };
      }),
    );
  }, [assets, live, layers.stations]);
  return null;
}

function Clock() {
  useFrame(({ clock }) => {
    shared.uTime.value = clock.elapsedTime;
  });
  return null;
}

export function MumbaiScene({ assets, quality }: { assets: MumbaiAssets; quality: MumbaiQuality }) {
  bindAssets(assets);
  const layers = useMumbaiStore((s) => s.layers);
  const weather = useMumbaiStore((s) => (s.mode === "live" ? (s.live?.weather ?? null) : null));
  const avgAqi = useMumbaiStore((s) => s.kpis.avgAqi);
  return (
    <>
      <Clock />
      <DataBridge assets={assets} />
      <Lighting hazeAqi={avgAqi} />
      <MumbaiCamera assets={assets} />
      <Interaction assets={assets} />
      <LabelProjector />
      <Land assets={assets} />
      <Networks assets={assets} />
      <Buildings assets={assets} />
      <Landmarks assets={assets} />
      <Life assets={assets} trafficCount={quality.traffic} />
      {layers.stations && <StationPins assets={assets} />}
      {layers.fires && <FireMarkers assets={assets} />}
      <SelectionRing assets={assets} />
      {layers.wind && weather && <Wind windFrom={weather.windFrom} speed={weather.windSpeed} />}
      {layers.weather && weather && (weather.precipitation ?? 0) > 0.05 && <Rain intensity={weather.precipitation ?? 0} />}
      {layers.weather && <Clouds assets={assets} cover={weather?.cloudCover ?? 25} />}
    </>
  );
}
