import { useLocalSearchParams } from "expo-router";
import { Radio } from "lucide-react-native";
import { ScrollView, View } from "react-native";
import { getAqiBand } from "@aura/lib/aqi";
import { PROVENANCE_INFO } from "@aura/lib/cities/mumbai-air";
import { forecastBars, timeAgo } from "@/lib/format";
import { useAir } from "@/state/app";
import { font } from "@/theme/tokens";
import { useTheme } from "@/theme/useTheme";
import { HereCard } from "@/ui/air/HereCard";
import { ForecastCard } from "@/ui/air/ForecastCard";
import { AqiChip } from "@/ui/AqiChip";
import { Card } from "@/ui/Card";
import { StackHeader } from "@/ui/StackHeader";
import { Txt } from "@/ui/Txt";

export default function ZoneDetail() {
  const { t } = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const city = useAir((s) => s.city);
  const zone = useAir((s) => s.view?.zones.find((z) => z.id === id) ?? null);
  const now = new Date();

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <StackHeader title={zone?.name ?? "Zone"} eyebrow={zone?.region} />
      {!zone ? (
        <View style={{ padding: 12 }}>
          <Card>
            <Txt>This zone is not in the selected city.</Txt>
          </Card>
        </View>
      ) : (
        <ScrollView contentContainerStyle={{ padding: 12, gap: 12, paddingBottom: 40 }}>
          <HereCard zone={zone} reason="here" city={city} now={now} onOpen={() => undefined} />
          <ForecastCard bars={forecastBars(zone.forecast, now)} />

          <Card>
            <Txt variant="label">How this value was obtained</Txt>
            <Txt style={{ marginTop: 8 }} tone="ink2">
              {PROVENANCE_INFO[zone.provenance].detail}
            </Txt>
            {zone.stations.length > 0 && (
              <View style={{ marginTop: 12, gap: 2 }}>
                {zone.stations.map((s) => (
                  <View key={s.id} style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8, borderTopWidth: 1, borderTopColor: t.line }}>
                    <Radio size={16} color={t.muted} />
                    <View style={{ flex: 1 }}>
                      <Txt numberOfLines={2} style={{ fontFamily: font.medium, fontSize: 14 }}>
                        {s.name}
                      </Txt>
                      <Txt variant="small">
                        {s.distanceKm.toFixed(1)} km · weight {Math.round(s.weight * 100)}% · {timeAgo(s.observedAt, now)}
                      </Txt>
                    </View>
                    <AqiChip aqi={s.aqi} size="sm" />
                  </View>
                ))}
              </View>
            )}
          </Card>

          {zone.aqi !== null && (
            <Card>
              <Txt variant="label">What {getAqiBand(zone.aqi).category} means</Txt>
              <Txt style={{ marginTop: 8 }} tone="ink2">
                {getAqiBand(zone.aqi).advice} AQI here is indicative: computed from the latest hourly concentrations, while the official Indian AQI uses 24-hour averages.
              </Txt>
            </Card>
          )}
        </ScrollView>
      )}
    </View>
  );
}
