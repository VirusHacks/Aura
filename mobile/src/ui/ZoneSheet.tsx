import { router } from "expo-router";
import { ChevronRight, X } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { METRIC_LABEL, METRIC_UNIT, type AirMetric, metricValue } from "@aura/lib/cities/mumbai-air";
import type { ViewZone } from "@/lib/cityView";
import { timeAgo } from "@/lib/format";
import { useTheme } from "@/theme/useTheme";
import { AqiChip } from "./AqiChip";
import { Card } from "./Card";
import { ProvenancePill } from "./ProvenancePill";
import { Txt } from "./Txt";

/** The selected zone over the map: value, label, how it was obtained, and a way in. */
export function ZoneSheet({ zone, metric, now, onClose }: { zone: ViewZone; metric: AirMetric; now: Date; onClose: () => void }) {
  const { t } = useTheme();
  const v = metricValue(zone, metric);
  return (
    <Card>
      <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 10 }}>
        <View style={{ flex: 1 }}>
          <Txt variant="label">{zone.region}</Txt>
          <Txt variant="title" style={{ marginTop: 3 }}>
            {zone.name}
          </Txt>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} hitSlop={10}>
          <X size={20} color={t.muted} />
        </Pressable>
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginTop: 10 }}>
        <AqiChip aqi={zone.aqi} />
        {metric !== "aqi" && (
          <Txt variant="small">
            {METRIC_LABEL[metric]} {v === null ? "—" : Math.round(v)} {METRIC_UNIT[metric]}
          </Txt>
        )}
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
        <ProvenancePill provenance={zone.provenance} />
        <Txt variant="small">{zone.observedAt ? timeAgo(zone.observedAt, now) : "No fresh reading for this area"}</Txt>
      </View>
      <Pressable
        accessibilityRole="button"
        onPress={() => router.push(`/zones/${zone.id}`)}
        style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: t.line }}
      >
        <Txt variant="label" tone="accent">
          Zone details
        </Txt>
        <ChevronRight size={16} color={t.accent} />
      </Pressable>
    </Card>
  );
}
