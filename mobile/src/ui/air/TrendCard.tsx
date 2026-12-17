import { useState } from "react";
import { View } from "react-native";
import Svg, { Defs, LinearGradient, Path, Stop } from "react-native-svg";
import { istTime } from "@/lib/format";
import { useTheme } from "@/theme/useTheme";
import { Card } from "../Card";
import { Txt } from "../Txt";

/** City-average AQI over the recorded last 24 h. */
export function TrendCard({ trend }: { trend: { time: string; aqi: number }[] }) {
  const { t } = useTheme();
  const [w, setW] = useState(300);
  if (trend.length < 2) return null;
  const H = 80;
  const min = Math.min(...trend.map((p) => p.aqi));
  const max = Math.max(...trend.map((p) => p.aqi));
  const span = Math.max(20, max - min);
  const pts = trend.map((p, i) => [(i / (trend.length - 1)) * w, H - 6 - ((p.aqi - min) / span) * (H - 12)] as const);
  const line = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  return (
    <Card>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" }}>
        <Txt variant="label">City · last 24 h</Txt>
        <Txt variant="small">
          {min}–{max} AQI
        </Txt>
      </View>
      <View style={{ marginTop: 12 }} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
        <Svg width={w} height={H}>
          <Defs>
            <LinearGradient id="fill" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={t.accent} stopOpacity={0.22} />
              <Stop offset="1" stopColor={t.accent} stopOpacity={0} />
            </LinearGradient>
          </Defs>
          <Path d={`${line} L${w},${H} L0,${H} Z`} fill="url(#fill)" />
          <Path d={line} stroke={t.accent} strokeWidth={2} fill="none" strokeLinejoin="round" strokeLinecap="round" />
        </Svg>
      </View>
      <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 4 }}>
        <Txt variant="mono" style={{ color: t.muted }}>
          {istTime(trend[0].time)}
        </Txt>
        <Txt variant="mono" style={{ color: t.muted }}>
          {istTime(trend[trend.length - 1].time)} IST
        </Txt>
      </View>
    </Card>
  );
}
