import { Navigation, Search } from "lucide-react-native";
import { useMemo, useState } from "react";
import { TextInput, View } from "react-native";
import type { ViewZone } from "@/lib/cityView";
import { font } from "@/theme/tokens";
import { useTheme } from "@/theme/useTheme";
import { Button } from "../Button";
import { Card } from "../Card";
import { Txt } from "../Txt";
import { ZoneRow } from "../ZoneRow";

/** "Where to?": pick a destination zone, then start from where you are. */
export function DestinationPicker({ zones, fromName, canStart, busy, onStart, locationNote }: { zones: ViewZone[]; fromName: string | null; canStart: boolean; busy: boolean; onStart: (zoneId: string) => void; locationNote: string | null }) {
  const { t } = useTheme();
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<string | null>(null);
  const list = useMemo(() => {
    const n = q.trim().toLowerCase();
    return zones.filter((z) => !n || z.name.toLowerCase().includes(n) || z.region.toLowerCase().includes(n)).slice(0, n ? 12 : 6);
  }, [zones, q]);
  const dest = zones.find((z) => z.id === picked) ?? null;

  return (
    <Card>
      <Txt variant="label">New trip</Txt>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 10 }}>
        <Navigation size={16} color={t.accent} />
        <Txt tone="ink2" style={{ flex: 1 }}>
          From <Txt style={{ fontFamily: font.semibold }}>{fromName ?? "your location"}</Txt>
        </Txt>
      </View>
      {locationNote && (
        <Txt variant="small" style={{ marginTop: 6 }}>
          {locationNote}
        </Txt>
      )}
      <Txt variant="title" style={{ marginTop: 14 }}>
        Where to?
      </Txt>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 8, paddingHorizontal: 12, height: 44, borderRadius: 12, backgroundColor: t.hover, borderWidth: 1, borderColor: t.line }}>
        <Search size={17} color={t.muted} />
        <TextInput
          value={dest && !q ? dest.name : q}
          onChangeText={(v) => {
            setQ(v);
            setPicked(null);
          }}
          placeholder="Search a destination zone"
          placeholderTextColor={t.faint}
          style={{ flex: 1, fontFamily: font.regular, fontSize: 15, color: t.ink }}
          accessibilityLabel="Destination"
        />
      </View>
      {!dest && (
        <View style={{ marginTop: 4 }}>
          {list.map((z) => (
            <ZoneRow
              key={z.id}
              zone={z}
              onPress={() => {
                setPicked(z.id);
                setQ("");
              }}
            />
          ))}
        </View>
      )}
      <View style={{ marginTop: 14 }}>
        <Button label={dest ? `Start trip to ${dest.name}` : "Pick a destination"} disabled={!dest || !canStart} busy={busy} onPress={() => dest && onStart(dest.id)} />
      </View>
    </Card>
  );
}
