import { Camera, type CameraRef, GeoJSONSource, Layer, Map as MapLibre, UserLocation } from "@maplibre/maplibre-react-native";
import { LocateFixed, Maximize } from "lucide-react-native";
import { useEffect, useMemo, useRef, useState } from "react";
import { Pressable, View } from "react-native";
import { AQI_BANDS } from "@aura/lib/aqi";
import type { AirMetric } from "@aura/lib/cities/mumbai-air";
import { cityBounds } from "@/lib/catalog";
import { UNAVAILABLE_COLOR, mapStyleUrl, zonesGeoJson } from "@/lib/mapData";
import { useAir } from "@/state/app";
import { location, useLocation } from "@/state/location";
import { font, shadow } from "@/theme/tokens";
import { useTheme } from "@/theme/useTheme";
import { Screen } from "@/ui/Screen";
import { Segmented } from "@/ui/Segmented";
import { Txt } from "@/ui/Txt";
import { ZoneSheet } from "@/ui/ZoneSheet";

const METRICS: { value: AirMetric; label: string }[] = [
  { value: "aqi", label: "AQI" },
  { value: "pm25", label: "PM2.5" },
  { value: "pm10", label: "PM10" },
  { value: "no2", label: "NO₂" },
];

export default function MapTab() {
  const { t, dark } = useTheme();
  const city = useAir((s) => s.city);
  const view = useAir((s) => s.view);
  const fix = useLocation((s) => s.fix);
  const permission = useLocation((s) => s.permission);
  const camera = useRef<CameraRef>(null);
  const [metric, setMetric] = useState<AirMetric>("aqi");
  // A selection belongs to the city it was made in: switching city clears it without an effect.
  const [picked, setPicked] = useState<{ city: string; id: string } | null>(null);
  const selected = picked?.city === city ? picked.id : null;
  const setSelected = (id: string | null) => setPicked(id ? { city, id } : null);
  const bounds = useMemo(() => cityBounds(city), [city]);

  useEffect(() => {
    camera.current?.fitBounds(bounds, { padding: { top: 90, right: 30, bottom: 160, left: 30 }, duration: 600 });
  }, [bounds]);

  const data = useMemo(() => zonesGeoJson(view?.zones ?? [], metric, selected), [view, metric, selected]);
  const zone = view?.zones.find((z) => z.id === selected) ?? null;

  return (
    <Screen scroll={false}>
      <MapLibre
        style={{ flex: 1 }}
        mapStyle={mapStyleUrl(dark)}
        logo={false}
        attribution
        // OpenStreetMap attribution stays visible: top-left, clear of the legend and zone sheet.
        attributionPosition={{ top: 76, left: 14 }}
        compass={false}
        onPress={() => setSelected(null)}
      >
        <Camera ref={camera} initialViewState={{ bounds, padding: { top: 90, right: 30, bottom: 160, left: 30 } }} />
        {permission === "granted" && <UserLocation />}
        <GeoJSONSource
          id="zones"
          data={data}
          onPress={(e) => {
            e.stopPropagation();
            const id = e.nativeEvent.features[0]?.properties?.id;
            if (typeof id === "string") setSelected(id);
          }}
        >
          <Layer
            type="circle"
            id="zone-halo"
            paint={{
              "circle-color": ["get", "color"],
              "circle-opacity": ["case", ["==", ["get", "available"], 1], 0.22, 0.12],
              "circle-radius": ["interpolate", ["linear"], ["zoom"], 9, 14, 12, 34, 14, 70],
            }}
          />
          <Layer
            type="circle"
            id="zone-dot"
            paint={{
              "circle-color": ["get", "color"],
              "circle-radius": ["interpolate", ["linear"], ["zoom"], 9, 9, 13, 15],
              "circle-stroke-color": ["case", ["==", ["get", "selected"], 1], t.accent, "#ffffff"],
              "circle-stroke-width": ["case", ["==", ["get", "selected"], 1], 3.5, 2],
            }}
          />
          <Layer
            type="symbol"
            id="zone-value"
            layout={{
              "text-field": ["case", ["==", ["get", "available"], 1], ["to-string", ["get", "value"]], "—"],
              "text-font": ["Noto Sans Bold"],
              "text-size": ["interpolate", ["linear"], ["zoom"], 9, 9, 13, 12],
              "text-allow-overlap": true,
            }}
            paint={{ "text-color": "#ffffff", "text-halo-color": "rgba(0,0,0,0.25)", "text-halo-width": 0.6 }}
          />
          <Layer
            type="symbol"
            id="zone-name"
            minzoom={11.5}
            layout={{ "text-field": ["get", "name"], "text-font": ["Noto Sans Regular"], "text-size": 11, "text-offset": [0, 1.7], "text-anchor": "top" }}
            paint={{ "text-color": t.ink2, "text-halo-color": t.panelSolid, "text-halo-width": 1.4 }}
          />
        </GeoJSONSource>
      </MapLibre>

      <View pointerEvents="box-none" style={{ position: "absolute", top: 10, left: 12, right: 12, gap: 8 }}>
        <View style={[{ borderRadius: 13 }, shadow(dark)]}>
          <View style={{ backgroundColor: t.panelSolid, borderRadius: 13 }}>
            <Segmented options={METRICS} value={metric} onChange={setMetric} />
          </View>
        </View>
        <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8 }}>
          <MapButton label="Show the whole city" onPress={() => camera.current?.fitBounds(bounds, { padding: { top: 90, right: 30, bottom: 160, left: 30 }, duration: 500 })}>
            <Maximize size={18} color={t.ink2} />
          </MapButton>
          <MapButton
            label="Centre on my location"
            onPress={async () => {
              if (permission !== "granted") await location.getState().request();
              const p = (await location.getState().locate()) ?? fix;
              if (p) camera.current?.flyTo({ center: [p.lon, p.lat], zoom: 13.5, duration: 700 });
            }}
          >
            <LocateFixed size={18} color={t.accent} />
          </MapButton>
        </View>
      </View>

      <View pointerEvents="box-none" style={{ position: "absolute", bottom: 12, left: 12, right: 12 }}>
        {zone && view ? (
          <ZoneSheet zone={zone} metric={metric} now={new Date()} onClose={() => setSelected(null)} />
        ) : (
          <Legend />
        )}
      </View>
    </Screen>
  );
}

function MapButton({ children, label, onPress }: { children: React.ReactNode; label: string; onPress: () => void }) {
  const { t, dark } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={[{ width: 42, height: 42, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: t.panelSolid, borderWidth: 1, borderColor: t.line }, shadow(dark)]}
    >
      {children}
    </Pressable>
  );
}

/** The website's AQI legend: the six CPCB bands plus "no data". */
function Legend() {
  const { t, dark } = useTheme();
  return (
    <View style={[{ flexDirection: "row", alignItems: "center", padding: 8, borderRadius: 12, backgroundColor: t.panelSolid, borderWidth: 1, borderColor: t.line, gap: 3 }, shadow(dark)]}>
      {AQI_BANDS.map((b) => (
        <View key={b.category} style={{ flex: 1, alignItems: "center", gap: 4 }}>
          <View style={{ height: 6, alignSelf: "stretch", borderRadius: 3, backgroundColor: b.color }} />
          <Txt style={{ fontFamily: font.semibold, fontSize: 8.5, letterSpacing: 0.4, color: t.muted }}>{b.short}</Txt>
        </View>
      ))}
      <View style={{ flex: 1, alignItems: "center", gap: 4 }}>
        <View style={{ height: 6, alignSelf: "stretch", borderRadius: 3, backgroundColor: UNAVAILABLE_COLOR }} />
        <Txt style={{ fontFamily: font.semibold, fontSize: 8.5, letterSpacing: 0.4, color: t.muted }}>NO DATA</Txt>
      </View>
    </View>
  );
}
