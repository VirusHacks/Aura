import type { Metadata, Viewport } from "next";
import AeroscopeApp from "@/components/AeroscopeApp";

export const metadata: Metadata = {
  title: "Live map — AEROSCOPE",
  description:
    "A 3D map of Delhi with live air quality from CPCB / DPCC monitoring stations, a 24 h forecast and satellite fire detections.",
};

// The city handles pinch and drag itself, so page zoom stays off here only.
export const viewport: Viewport = {
  maximumScale: 1,
  themeColor: "#e8e3d8",
};

export default function MapPage() {
  return (
    <>
      <h1 className="sr-only">AEROSCOPE — Delhi Air Intelligence: a 3D map of Delhi with live air quality from CPCB / DPCC monitoring stations</h1>
      <AeroscopeApp />
    </>
  );
}
