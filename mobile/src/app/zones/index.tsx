import { router } from "expo-router";
import { Search } from "lucide-react-native";
import { useMemo, useState } from "react";
import { FlatList, TextInput, View } from "react-native";
import { CITIES } from "@aura/lib/cities/registry";
import { useAir } from "@/state/app";
import { font } from "@/theme/tokens";
import { useTheme } from "@/theme/useTheme";
import { Card } from "@/ui/Card";
import { StackHeader } from "@/ui/StackHeader";
import { Txt } from "@/ui/Txt";
import { ZoneRow } from "@/ui/ZoneRow";

export default function ZonesScreen() {
  const { t } = useTheme();
  const view = useAir((s) => s.view);
  const city = useAir((s) => s.city);
  const [q, setQ] = useState("");
  const zones = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return [...(view?.zones ?? [])]
      .filter((z) => !needle || z.name.toLowerCase().includes(needle) || z.region.toLowerCase().includes(needle))
      .sort((a, b) => (b.aqi ?? -1) - (a.aqi ?? -1) || a.name.localeCompare(b.name));
  }, [view, q]);

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <StackHeader title={`${CITIES[city].name} zones`} eyebrow={`${view?.zones.length ?? 0} zones · worst first`} />
      <View style={{ marginHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, height: 44, borderRadius: 12, backgroundColor: t.panelSolid, borderWidth: 1, borderColor: t.line }}>
        <Search size={17} color={t.muted} />
        <TextInput
          value={q}
          onChangeText={setQ}
          placeholder="Search zones or regions"
          placeholderTextColor={t.faint}
          style={{ flex: 1, fontFamily: font.regular, fontSize: 15, color: t.ink }}
          autoCorrect={false}
          accessibilityLabel="Search zones"
        />
      </View>
      <FlatList
        data={zones}
        keyExtractor={(z) => z.id}
        contentContainerStyle={{ padding: 12, paddingBottom: 40 }}
        ListEmptyComponent={
          <Card>
            <Txt variant="small">No zone matches “{q}”.</Txt>
          </Card>
        }
        renderItem={({ item, index }) => (
          <View style={{ backgroundColor: t.panelSolid, borderColor: t.line, borderLeftWidth: 1, borderRightWidth: 1, borderTopWidth: index === 0 ? 1 : 0, borderBottomWidth: 1, borderTopLeftRadius: index === 0 ? 14 : 0, borderTopRightRadius: index === 0 ? 14 : 0, borderBottomLeftRadius: index === zones.length - 1 ? 14 : 0, borderBottomRightRadius: index === zones.length - 1 ? 14 : 0, paddingHorizontal: 8 }}>
            <ZoneRow zone={item} onPress={() => router.push(`/zones/${item.id}`)} />
          </View>
        )}
      />
    </View>
  );
}
