"use client";

import { Component, useEffect, useState, type ReactNode } from "react";
import { PerformanceMonitor } from "@react-three/drei";
import { Canvas } from "@react-three/fiber";
import * as THREE from "three";
import { loadMumbaiAssets, type MumbaiAssets } from "./assets";
import { MumbaiScene, type MumbaiQuality } from "./MumbaiScene";

function detectQuality(): MumbaiQuality {
  const coarse = window.matchMedia("(pointer: coarse)").matches;
  const small = Math.min(window.innerWidth, window.innerHeight) < 720;
  // 8 GB-class laptops (MacBook Air M1) get the desktop profile; phones get fewer vehicles.
  return coarse || small ? { mobile: true, traffic: 900 } : { mobile: false, traffic: 2600 };
}

class SceneErrorBoundary extends Component<{ children: ReactNode }, { error: string | null }> {
  state = { error: null as string | null };
  static getDerivedStateFromError(error: unknown) {
    return { error: error instanceof Error ? error.message : String(error) };
  }
  render() {
    if (this.state.error) return <Unavailable detail={this.state.error} />;
    return this.props.children;
  }
}

function Unavailable({ detail }: { detail: string }) {
  return (
    <div className="absolute inset-0 grid place-items-center p-6">
      <div className="aq-panel max-w-sm p-5 text-sm">
        <p className="aq-eyebrow mb-2">3D view unavailable</p>
        <p className="text-[var(--ink)]">Mumbai could not be rendered in this browser. The data panels still work.</p>
        <p className="mt-2 text-[11px] text-[var(--muted)]">{detail}</p>
      </div>
    </div>
  );
}

export default function MumbaiCanvas() {
  const [quality] = useState(detectQuality);
  const [assets, setAssets] = useState<MumbaiAssets | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [frameloop, setFrameloop] = useState<"always" | "never">("always");
  const [dpr, setDpr] = useState(() => Math.min(window.devicePixelRatio || 1, quality.mobile ? 1.5 : 1.75));

  useEffect(() => {
    let alive = true;
    loadMumbaiAssets({ smallScreen: quality.mobile })
      .then((a) => alive && setAssets(a))
      .catch((e: unknown) => alive && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      alive = false;
    };
  }, [quality.mobile]);

  useEffect(() => {
    const onVis = () => setFrameloop(document.hidden ? "never" : "always");
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  if (error) return <Unavailable detail={`Geography assets failed to load: ${error}`} />;
  if (!assets) return null;

  return (
    <SceneErrorBoundary>
      <Canvas
        shadows={{ type: THREE.PCFShadowMap }}
        dpr={dpr}
        frameloop={frameloop}
        gl={{ antialias: true, powerPreference: "high-performance", alpha: true }}
        camera={{ fov: 32, near: 1, far: 30000, position: [0, 4000, 3000] }}
        onCreated={({ gl }) => {
          gl.toneMapping = THREE.NeutralToneMapping;
          gl.toneMappingExposure = 1.0;
          gl.setClearColor(0x000000, 0);
        }}
        style={{ touchAction: "none" }}
      >
        <PerformanceMonitor
          onDecline={() => setDpr((d) => Math.max(1, d - 0.25))}
          onIncline={() => setDpr((d) => Math.min(quality.mobile ? 1.5 : 1.75, d + 0.25, window.devicePixelRatio || 1))}
        />
        <MumbaiScene assets={assets} quality={quality} />
      </Canvas>
    </SceneErrorBoundary>
  );
}
