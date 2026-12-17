import { Flag, Pause, Play, Square } from "lucide-react-native";
import { View } from "react-native";
import type { TripStatusResponse } from "@aura/types/api";
import type { ViewZone } from "@/lib/cityView";
import { font } from "@/theme/tokens";
import { useTheme } from "@/theme/useTheme";
import { AqiChip } from "../AqiChip";
import { Button } from "../Button";
import { Card } from "../Card";
import { Txt } from "../Txt";

const minutes = (s: number) => (s < 3600 ? `${Math.max(0, Math.round(s / 60))} min` : `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min`);

/** The trip in progress: where you are, the air there, exposure so far, controls. */
export function TripCard({ trip, here, destination, busy, noReading, onPause, onResume, onEnd, onRoutes }: {
  trip: TripStatusResponse;
  here: ViewZone | null;
  destination: ViewZone | null;
  busy: boolean;
  noReading: boolean;
  onPause: () => void;
  onResume: () => void;
  onEnd: () => void;
  onRoutes: () => void;
}) {
  const { t } = useTheme();
  const paused = trip.phase === "paused";
  const s = trip.summary;
  return (
    <Card>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <Txt variant="label" tone={paused ? "muted" : "accent"}>
          {paused ? "Trip paused" : "Trip in progress"}
        </Txt>
        <Txt variant="mono" style={{ color: t.muted }}>
          {minutes(s.durationSeconds)}
        </Txt>
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 10 }}>
        <Flag size={15} color={t.muted} />
        <Txt tone="ink2">
          To <Txt style={{ fontFamily: font.semibold }}>{destination?.name ?? "your destination"}</Txt>
        </Txt>
      </View>

      <View style={{ marginTop: 14, padding: 12, borderRadius: 12, backgroundColor: t.hover, flexDirection: "row", alignItems: "center", gap: 12 }}>
        <View style={{ flex: 1 }}>
          <Txt variant="label" style={{ fontSize: 9.5 }}>
            Now in
          </Txt>
          <Txt variant="title" style={{ marginTop: 2 }}>
            {here?.name ?? "Waiting for your position…"}
          </Txt>
          {noReading && <Txt variant="small">No fresh reading for this area, so alerts are paused.</Txt>}
        </View>
        {here && <AqiChip aqi={noReading ? null : here.aqi} />}
      </View>

      <View style={{ flexDirection: "row", marginTop: 14 }}>
        <Stat label="Avg AQI" value={s.averageAqi === null ? "—" : String(s.averageAqi)} />
        <Stat label="Peak" value={s.peakAqi === null ? "—" : String(s.peakAqi)} sub={s.peakZoneName ?? undefined} />
        <Stat label="Poor air" value={minutes(s.secondsAtOrAbovePoor)} />
        <Stat label="Alerts" value={String(s.alertCount)} />
      </View>

      <View style={{ gap: 10, marginTop: 16 }}>
        <Button label="Compare a cleaner route" kind="secondary" onPress={onRoutes} busy={busy} disabled={paused} />
        <View style={{ flexDirection: "row", gap: 10 }}>
          <View style={{ flex: 1 }}>
            {paused ? (
              <Button label="Resume" kind="secondary" icon={<Play size={16} color={t.ink} />} onPress={onResume} disabled={busy} />
            ) : (
              <Button label="Pause" kind="secondary" icon={<Pause size={16} color={t.ink} />} onPress={onPause} disabled={busy} />
            )}
          </View>
          <View style={{ flex: 1 }}>
            <Button label="End trip" kind="quiet" icon={<Square size={14} color={t.accent} />} onPress={onEnd} disabled={busy} />
          </View>
        </View>
      </View>
    </Card>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <View style={{ flex: 1 }}>
      <Txt variant="label" style={{ fontSize: 9 }}>
        {label}
      </Txt>
      <Txt style={{ fontFamily: font.semibold, fontSize: 17, marginTop: 3, fontVariant: ["tabular-nums"] }}>{value}</Txt>
      {sub && (
        <Txt variant="small" numberOfLines={1} style={{ fontSize: 10.5 }}>
          {sub}
        </Txt>
      )}
    </View>
  );
}
