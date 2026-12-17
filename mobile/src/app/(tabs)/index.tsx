import { router } from "expo-router";
import { CloudOff, Thermometer, Wind } from "lucide-react-native";
import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, View } from "react-native";
import { compass } from "@aura/lib/formatting";
import { forecastBars, timeAgo } from "@/lib/format";
import { nearMe } from "@/lib/nearMe";
import { air, useAir } from "@/state/app";
import { location, useLocation } from "@/state/location";
import { useTheme } from "@/theme/useTheme";
import { ForecastCard } from "@/ui/air/ForecastCard";
import { HereCard } from "@/ui/air/HereCard";
import { KpiRow } from "@/ui/air/KpiRow";
import { TrendCard } from "@/ui/air/TrendCard";
import { Card } from "@/ui/Card";
import { Screen } from "@/ui/Screen";
import { Txt } from "@/ui/Txt";
import { ZoneRow } from "@/ui/ZoneRow";

export default function AirTab() {
  const { t } = useTheme();
  const view = useAir((s) => s.view);
  const city = useAir((s) => s.city);
  const trend = useAir((s) => s.trend);
  const loading = useAir((s) => s.loading);
  const error = useAir((s) => s.error);
  const fix = useLocation((s) => s.fix);
  const permission = useLocation((s) => s.permission);
  const [now, setNow] = useState(() => new Date());

  // Ask for location on first open; refresh the clock (and data) every 10 minutes while open.
  useEffect(() => {
    void location
      .getState()
      .check()
      .then(() => {
        if (location.getState().permission === "unknown") void location.getState().request();
      });
    const id = setInterval(() => {
      setNow(new Date());
      void air.getState().refresh();
    }, 10 * 60_000);
    return () => clearInterval(id);
  }, []);

  const near = useMemo(() => nearMe(fix, city), [fix, city]);
  const zone = view?.zones.find((z) => z.id === near.zoneId) ?? null;
  const worst = useMemo(() => (view ? [...view.zones].filter((z) => z.aqi !== null).sort((a, b) => b.aqi! - a.aqi!).slice(0, 4) : []), [view]);

  const refresh = () => {
    setNow(new Date());
    void air.getState().refresh();
    void location.getState().locate();
  };

  if (!view) {
    return (
      <Screen>
        <View style={{ paddingTop: 80, alignItems: "center" }}>
          <ActivityIndicator color={t.accent} />
        </View>
      </Screen>
    );
  }

  return (
    <Screen onRefresh={refresh} refreshing={loading}>
      {error && (
        <Card style={{ flexDirection: "row", gap: 10, alignItems: "center" }}>
          <CloudOff size={18} color={t.amber} />
          <View style={{ flex: 1 }}>
            <Txt variant="small" tone="ink2">
              {error}
            </Txt>
            {view.generatedAt && <Txt variant="small">Showing the reading from {timeAgo(view.generatedAt, now)}.</Txt>}
          </View>
          <Pressable accessibilityRole="button" onPress={refresh} hitSlop={8}>
            <Txt variant="label" tone="accent">
              Retry
            </Txt>
          </Pressable>
        </Card>
      )}

      {zone && (
        <HereCard
          zone={zone}
          reason={near.reason}
          city={city}
          now={now}
          onAskLocation={permission === "denied" ? undefined : () => void location.getState().request()}
          onOpen={() => router.push(`/zones/${zone.id}`)}
        />
      )}

      {zone && <ForecastCard bars={forecastBars(zone.forecast, now)} />}

      <KpiRow kpis={view.kpis} />

      <TrendCard trend={trend} />

      {worst.length > 0 && (
        <Card>
          <Txt variant="label">Worst air right now</Txt>
          <View style={{ marginTop: 6 }}>
            {worst.map((z) => (
              <ZoneRow key={z.id} zone={z} onPress={() => router.push(`/zones/${z.id}`)} />
            ))}
          </View>
          <Pressable accessibilityRole="button" onPress={() => router.push("/zones")} style={{ marginTop: 8, paddingVertical: 8 }}>
            <Txt variant="label" tone="accent">
              See all {view.zones.length} zones ›
            </Txt>
          </Pressable>
        </Card>
      )}

      {view.weather && (
        <View style={{ flexDirection: "row", gap: 16, justifyContent: "center", paddingTop: 2 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
            <Thermometer size={14} color={t.muted} />
            <Txt variant="small">{Math.round(view.weather.temperature)}°C</Txt>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
            <Wind size={14} color={t.muted} />
            <Txt variant="small">
              {view.weather.windSpeed.toFixed(1)} m/s from {compass(view.weather.windFrom)}
            </Txt>
          </View>
        </View>
      )}

      <Txt variant="small" style={{ textAlign: "center", paddingHorizontal: 16, fontSize: 11.5 }}>
        Indicative AQI from hourly concentrations; the official AQI uses 24-hour averages. Sources: CPCB / DPCC stations, OpenAQ, CAMS model.
      </Txt>
    </Screen>
  );
}
