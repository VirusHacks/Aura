import { View } from "react-native";
import { getAqiBand } from "@aura/lib/aqi";
import { font } from "@/theme/tokens";
import { useTheme } from "@/theme/useTheme";
import { Hatch } from "./Hatch";
import { Txt } from "./Txt";

/**
 * The website's zone label (.aq-label): a value chip in the AQI band colour
 * plus the band's short name. No value → hatched grey "NO DATA", never a colour.
 */
export function AqiChip({ aqi, value, size = "md" }: { aqi: number | null; value?: number | null; size?: "sm" | "md" }) {
  const { t } = useTheme();
  const band = aqi === null ? null : getAqiBand(aqi);
  const shown = value === undefined ? aqi : value;
  const h = size === "sm" ? 22 : 26;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6, padding: 3, borderRadius: 9, backgroundColor: t.panelSolid, borderWidth: 1, borderColor: t.line }}>
      <View style={{ minWidth: 32, height: h, paddingHorizontal: 6, borderRadius: 6, overflow: "hidden", alignItems: "center", justifyContent: "center", backgroundColor: band?.color ?? t.hover }}>
        {!band && <Hatch color={t.faint} />}
        <Txt style={{ fontFamily: font.bold, fontSize: size === "sm" ? 12 : 13.5, fontVariant: ["tabular-nums"], color: band?.ink ?? t.muted }}>
          {shown === null || shown === undefined ? "—" : Math.round(shown)}
        </Txt>
      </View>
      <Txt style={{ fontFamily: font.semibold, fontSize: 9.5, letterSpacing: 0.6, paddingRight: 5, color: t.ink2 }}>{band?.short ?? "NO DATA"}</Txt>
    </View>
  );
}
