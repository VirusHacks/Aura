import { View } from "react-native";
import Svg, { Rect } from "react-native-svg";
import { getAqiBand } from "@aura/lib/aqi";
import { useTheme } from "@/theme/useTheme";
import { Card } from "../Card";
import { Txt } from "../Txt";

/** Next 24 h for the zone: one bar per hour in its AQI band colour. */
export function ForecastCard({ bars }: { bars: { hour: string; aqi: number }[] }) {
  const { t } = useTheme();
  if (bars.length === 0) return null;
  const max = Math.max(200, ...bars.map((b) => b.aqi));
  const peak = bars.reduce((a, b) => (b.aqi > a.aqi ? b : a));
  const H = 72;
  return (
    <Card>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" }}>
        <Txt variant="label">Next 24 h · forecast</Txt>
        <Txt variant="small">
          peak {peak.aqi} at {peak.hour}:00
        </Txt>
      </View>
      <Svg width="100%" height={H} style={{ marginTop: 12 }} viewBox={`0 0 ${bars.length * 10} ${H}`} preserveAspectRatio="none">
        {bars.map((b, i) => {
          const h = Math.max(3, (b.aqi / max) * (H - 2));
          return <Rect key={i} x={i * 10 + 1.5} y={H - h} width={7} height={h} rx={2} fill={getAqiBand(b.aqi).color} />;
        })}
      </Svg>
      <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 6 }}>
        {bars
          .filter((_, i) => i % 6 === 0)
          .map((b) => (
            <Txt key={b.hour} variant="mono" style={{ color: t.muted, fontSize: 11 }}>
              {b.hour}:00
            </Txt>
          ))}
      </View>
      <Txt variant="small" style={{ marginTop: 8, fontSize: 11.5 }}>
        CAMS model forecast for this zone (IST).
      </Txt>
    </Card>
  );
}
