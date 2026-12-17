import { View } from "react-native";
import { getAqiBand } from "@aura/lib/aqi";
import { font } from "@/theme/tokens";
import { Txt } from "./Txt";

/** The coloured category pill next to a big AQI (website KPI card: "296 [Poor]"). */
export function CategoryPill({ aqi, large = false }: { aqi: number; large?: boolean }) {
  const band = getAqiBand(aqi);
  return (
    <View style={{ alignSelf: "flex-start", paddingHorizontal: large ? 12 : 8, height: large ? 32 : 24, borderRadius: 8, justifyContent: "center", backgroundColor: band.color }}>
      <Txt style={{ fontFamily: font.semibold, fontSize: large ? 15 : 12.5, color: band.ink }}>{band.category}</Txt>
    </View>
  );
}
