import { Activity, Droplets, TriangleAlert } from "lucide-react-native";
import { View } from "react-native";
import type { CityKpis } from "@aura/lib/cities/mumbai-air";
import { font } from "@/theme/tokens";
import { useTheme } from "@/theme/useTheme";
import { Card } from "../Card";
import { CategoryPill } from "../CategoryPill";
import { Txt } from "../Txt";

/** The website's three KPI cards: city-wide AQI, high-pollution zones, city-wide PM2.5. */
export function KpiRow({ kpis }: { kpis: CityKpis }) {
  const { t } = useTheme();
  return (
    <View style={{ gap: 12 }}>
      <Card>
        <Head icon={<Activity size={14} color={t.muted} />} label="City-wide avg AQI" />
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12, marginTop: 6 }}>
          <Txt variant="number" style={{ fontSize: 40, lineHeight: 44 }}>
            {kpis.avgAqi ?? "—"}
          </Txt>
          {kpis.avgAqi !== null && <CategoryPill aqi={kpis.avgAqi} />}
        </View>
      </Card>
      <View style={{ flexDirection: "row", gap: 12 }}>
        <Card style={{ flex: 1 }}>
          <Head icon={<TriangleAlert size={14} color={t.muted} />} label="High-pollution zones" />
          <View style={{ flexDirection: "row", alignItems: "baseline", gap: 4, marginTop: 6 }}>
            <Txt variant="number">{kpis.zonesWithData ? kpis.highZones : "—"}</Txt>
            <Txt style={{ fontFamily: font.regular, fontSize: 16, color: t.muted }}>/ {kpis.zoneCount}</Txt>
          </View>
        </Card>
        <Card style={{ flex: 1 }}>
          <Head icon={<Droplets size={14} color={t.muted} />} label="City-wide avg PM2.5" />
          <View style={{ flexDirection: "row", alignItems: "baseline", gap: 4, marginTop: 6 }}>
            <Txt variant="number">{kpis.avgPm25 ?? "—"}</Txt>
            <Txt variant="small">µg/m³</Txt>
          </View>
        </Card>
      </View>
    </View>
  );
}

function Head({ icon, label }: { icon: React.ReactNode; label: string }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 6, minHeight: 30 }}>
      <View style={{ marginTop: 1 }}>{icon}</View>
      <Txt variant="label" numberOfLines={2} style={{ flexShrink: 1, lineHeight: 15 }}>
        {label}
      </Txt>
    </View>
  );
}
