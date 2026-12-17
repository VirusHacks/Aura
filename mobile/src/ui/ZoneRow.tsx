import { ChevronRight } from "lucide-react-native";
import { Pressable, View } from "react-native";
import type { ViewZone } from "@/lib/cityView";
import { useTheme } from "@/theme/useTheme";
import { AqiChip } from "./AqiChip";
import { Txt } from "./Txt";

export function ZoneRow({ zone, onPress, value }: { zone: ViewZone; onPress: () => void; value?: number | null }) {
  const { t } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${zone.name}: ${zone.aqi === null ? "no data" : `AQI ${zone.aqi}`}`}
      onPress={onPress}
      style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 11, paddingHorizontal: 4, backgroundColor: pressed ? t.hover : "transparent", borderRadius: 10 })}
    >
      <View style={{ flex: 1 }}>
        <Txt style={{ fontFamily: "Geist_500Medium" }} numberOfLines={1}>
          {zone.name}
        </Txt>
        <Txt variant="small" numberOfLines={1}>
          {zone.region}
        </Txt>
      </View>
      <AqiChip aqi={zone.aqi} value={value} size="sm" />
      <ChevronRight size={16} color={t.faint} />
    </Pressable>
  );
}
