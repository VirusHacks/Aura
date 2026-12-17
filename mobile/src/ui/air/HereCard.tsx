import { LocateFixed, MapPin } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { getAqiBand } from "@aura/lib/aqi";
import { CITIES, type CityId } from "@aura/lib/cities/registry";
import type { ViewZone } from "@/lib/cityView";
import { timeAgo } from "@/lib/format";
import type { NearReason } from "@/lib/nearMe";
import { font } from "@/theme/tokens";
import { useTheme } from "@/theme/useTheme";
import { Card } from "../Card";
import { CategoryPill } from "../CategoryPill";
import { Hatch } from "../Hatch";
import { ProvenancePill } from "../ProvenancePill";
import { Txt } from "../Txt";

const EYEBROW: Record<NearReason, string> = { here: "You are in", "no-location": "City centre", outside: "City centre" };

/** The air where you are: zone, big AQI with its category, CPCB advice, how it was obtained, pollutants. */
export function HereCard({ zone, reason, city, now, onAskLocation, onOpen }: { zone: ViewZone; reason: NearReason; city: CityId; now: Date; onAskLocation?: () => void; onOpen: () => void }) {
  const { t } = useTheme();
  const band = zone.aqi === null ? null : getAqiBand(zone.aqi);
  return (
    <Card>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        <MapPin size={13} color={reason === "here" ? t.accent : t.muted} />
        <Txt variant="label" tone={reason === "here" ? "accent" : "muted"}>
          {EYEBROW[reason]}
        </Txt>
      </View>
      <Pressable accessibilityRole="button" accessibilityHint="Opens zone details" onPress={onOpen}>
        <Txt variant="heading" style={{ marginTop: 6 }}>
          {zone.name}
        </Txt>
        <Txt variant="small">{zone.region}</Txt>
      </Pressable>

      {band ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 14, marginTop: 14 }}>
          <Txt variant="display">{zone.aqi}</Txt>
          <View style={{ gap: 6, flex: 1 }}>
            <CategoryPill aqi={zone.aqi!} large />
            <Txt variant="label" style={{ fontSize: 9.5 }}>
              Indicative AQI
            </Txt>
          </View>
        </View>
      ) : (
        <View style={{ marginTop: 14, height: 76, borderRadius: 12, overflow: "hidden", backgroundColor: t.hover, justifyContent: "center", paddingHorizontal: 16 }}>
          <Hatch color={t.faint} opacity={0.3} />
          <Txt variant="title">No fresh reading for this area</Txt>
          <Txt variant="small">Missing data is never shown as clean air.</Txt>
        </View>
      )}

      {band && (
        <Txt style={{ marginTop: 12 }} tone="ink2">
          {band.advice}
        </Txt>
      )}

      <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8, marginTop: 12 }}>
        <ProvenancePill provenance={zone.provenance} />
        <Txt variant="small" style={{ flexShrink: 1 }}>
          {zone.provenance === "UNAVAILABLE" ? zone.basis : `${zone.basis} · ${timeAgo(zone.observedAt, now)}`}
        </Txt>
      </View>

      {band && (
        <View style={{ flexDirection: "row", marginTop: 14, borderTopWidth: 1, borderTopColor: t.line, paddingTop: 12 }}>
          <Stat label="PM2.5" value={zone.pm25} unit="µg/m³" />
          <Stat label="PM10" value={zone.pm10} unit="µg/m³" />
          <Stat label="NO₂ (model)" value={zone.no2} unit="µg/m³" />
        </View>
      )}

      {reason !== "here" && (
        <Pressable
          accessibilityRole="button"
          onPress={onAskLocation}
          disabled={!onAskLocation}
          style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 14, padding: 10, borderRadius: 10, backgroundColor: t.accentSoft }}
        >
          <LocateFixed size={16} color={t.accent} />
          <Txt variant="small" tone="ink2" style={{ flex: 1 }}>
            {reason === "outside" ? `You're outside ${CITIES[city].name}'s coverage, so this is the city centre.` : onAskLocation ? "Use your location to see the air where you are." : "Location is off. Turn it on in Android settings to see your zone."}
          </Txt>
        </Pressable>
      )}
    </Card>
  );
}

function Stat({ label, value, unit }: { label: string; value: number | null; unit: string }) {
  return (
    <View style={{ flex: 1 }}>
      <Txt variant="label" style={{ fontSize: 9.5 }}>
        {label}
      </Txt>
      <View style={{ flexDirection: "row", alignItems: "baseline", gap: 3, marginTop: 3 }}>
        <Txt style={{ fontFamily: font.semibold, fontSize: 19, fontVariant: ["tabular-nums"] }}>{value === null ? "—" : Math.round(value)}</Txt>
        <Txt variant="small" style={{ fontSize: 11 }}>
          {unit}
        </Txt>
      </View>
    </View>
  );
}
