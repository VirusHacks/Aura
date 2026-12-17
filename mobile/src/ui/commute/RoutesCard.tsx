import { X } from "lucide-react-native";
import { Pressable, View } from "react-native";
import type { RouteComparison, RouteOption } from "@aura/types/api";
import { font } from "@/theme/tokens";
import { useTheme } from "@/theme/useTheme";
import { AqiChip } from "../AqiChip";
import { Button } from "../Button";
import { Card } from "../Card";
import { Txt } from "../Txt";

/** Current route vs the cleaner one: exposure, time, and the zones each passes through. */
export function RoutesCard({ comparison, busy, onTake, onClose }: { comparison: RouteComparison; busy: boolean; onTake: () => void; onClose: () => void }) {
  const { t } = useTheme();
  const alt = comparison.alternative;
  return (
    <Card>
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <Txt variant="label" style={{ flex: 1 }}>
          Routes to your destination
        </Txt>
        <Pressable accessibilityRole="button" accessibilityLabel="Close routes" onPress={onClose} hitSlop={10}>
          <X size={18} color={t.muted} />
        </Pressable>
      </View>
      {alt && comparison.exposureReductionPercent !== null ? (
        <Txt variant="title" style={{ marginTop: 8 }}>
          {comparison.exposureReductionPercent}% less exposure{comparison.extraMinutes ? `, ${comparison.extraMinutes} min longer` : ", no extra time"}
        </Txt>
      ) : (
        <Txt variant="title" style={{ marginTop: 8 }}>
          Your current route is already the cleanest.
        </Txt>
      )}
      <View style={{ gap: 10, marginTop: 12 }}>
        <Option title="Current" option={comparison.current} />
        {alt && <Option title="Cleaner" option={alt} highlight />}
      </View>
      <Txt variant="small" style={{ marginTop: 10 }}>
        {comparison.note}
      </Txt>
      {alt && (
        <View style={{ marginTop: 12 }}>
          <Button label="Take the cleaner route" onPress={onTake} busy={busy} />
        </View>
      )}
    </Card>
  );
}

function Option({ title, option, highlight }: { title: string; option: RouteOption; highlight?: boolean }) {
  const { t } = useTheme();
  return (
    <View style={{ padding: 12, borderRadius: 12, backgroundColor: highlight ? t.accentSoft : t.hover, borderWidth: highlight ? 1 : 0, borderColor: t.accent }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <View style={{ flex: 1 }}>
          <Txt variant="label" tone={highlight ? "accent" : "muted"}>
            {title}
          </Txt>
          <Txt style={{ fontFamily: font.semibold, fontSize: 15, marginTop: 2 }}>
            {option.durationMinutes} min · {option.distanceKm.toFixed(1)} km
          </Txt>
        </View>
        <AqiChip aqi={option.averageAqi} size="sm" />
      </View>
      <Txt variant="small" numberOfLines={2} style={{ marginTop: 6 }}>
        via {option.zoneNames.join(" → ")}
      </Txt>
      <Txt variant="small" style={{ marginTop: 2 }}>
        Peak {option.peakAqi} at {option.peakZoneName}
      </Txt>
    </View>
  );
}
