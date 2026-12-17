import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CITIES } from "@aura/lib/cities/registry";
import { useAir } from "@/state/app";
import { font, shadow } from "@/theme/tokens";
import { useTheme } from "@/theme/useTheme";
import { AuraMark } from "./AuraMark";
import { CitySwitcher } from "./CitySwitcher";
import { StatusPill } from "./StatusPill";
import { Txt } from "./Txt";

/** The website's top bar: mark, AURA wordmark and city tagline, city menu, data status. */
export function Header() {
  const { t, dark } = useTheme();
  const insets = useSafeAreaInsets();
  const city = useAir((s) => s.city);
  const status = useAir((s) => s.view?.status ?? null);
  const loading = useAir((s) => s.loading);
  return (
    <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 12, paddingBottom: 8 }}>
      <View
        style={[
          { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 18, backgroundColor: t.panelSolid, borderWidth: 1, borderColor: t.line },
          shadow(dark),
        ]}
      >
        <AuraMark size={30} />
        <View style={{ flex: 1 }}>
          <Txt style={{ fontFamily: font.semibold, fontSize: 17, letterSpacing: 3.2 }}>AURA</Txt>
          <Txt numberOfLines={1} style={{ fontFamily: font.medium, fontSize: 9, letterSpacing: 1.3, color: t.muted }}>
            {CITIES[city].tagline}
          </Txt>
        </View>
        <CitySwitcher />
        <StatusPill status={status} loading={loading} />
      </View>
    </View>
  );
}
