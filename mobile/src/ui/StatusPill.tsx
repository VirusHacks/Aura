import { View } from "react-native";
import type { DataStatus } from "@/lib/cityView";
import { font } from "@/theme/tokens";
import { useTheme } from "@/theme/useTheme";
import { Txt } from "./Txt";

/** The website's data-status pill (.aq-status): amber frame, coloured dot and capital label. */
export function StatusPill({ status, loading }: { status: DataStatus | null; loading?: boolean }) {
  const { t } = useTheme();
  const label = loading && !status ? "Connecting" : status === "LIVE" ? "Live" : status === "CACHED" ? "Cached" : "No data";
  const color = status === "LIVE" ? t.good : status === "CACHED" ? t.amber : t.muted;
  return (
    <View
      accessibilityLabel={`Data status: ${label}`}
      style={{ flexDirection: "row", alignItems: "center", gap: 6, height: 26, paddingHorizontal: 9, borderRadius: 8, backgroundColor: t.amberSoft, borderWidth: 1, borderColor: `${t.amber}42` }}
    >
      <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: `${color}38`, alignItems: "center", justifyContent: "center" }}>
        <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: color }} />
      </View>
      <Txt style={{ fontFamily: font.semibold, fontSize: 10.5, letterSpacing: 0.9, textTransform: "uppercase", color }}>{label}</Txt>
    </View>
  );
}
