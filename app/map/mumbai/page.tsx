import type { Metadata, Viewport } from "next";
import MumbaiApp from "@/components/mumbai/MumbaiApp";

export const metadata: Metadata = {
  title: "Mumbai live map — Aura",
  description:
    "A 3D map of Mumbai built from OpenStreetMap, with live air quality from monitoring stations where available and the CAMS model elsewhere, each value labelled by where it comes from.",
};

export const viewport: Viewport = {
  maximumScale: 1,
  themeColor: "#e8e3d8",
};

export default function MumbaiMapPage() {
  return (
    <>
      <h1 className="sr-only">Aura — Mumbai Air Intelligence: a 3D map of Mumbai with live, labelled air-quality data</h1>
      <MumbaiApp />
    </>
  );
}
