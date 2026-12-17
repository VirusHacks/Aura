import { Pressable, View } from "react-native";
import { font, shadow } from "@/theme/tokens";
import { useTheme } from "@/theme/useTheme";
import { Txt } from "./Txt";

/** The website's pill segmented control (LIVE / WHAT-IF). */
export function Segmented<T extends string>({ options, value, onChange }: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  const { t, dark } = useTheme();
  return (
    <View style={{ flexDirection: "row", padding: 3, borderRadius: 11, backgroundColor: t.hover, borderWidth: 1, borderColor: t.line }}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(o.value)}
            style={[{ flex: 1, height: 32, borderRadius: 8, alignItems: "center", justifyContent: "center" }, active && { backgroundColor: t.panelSolid, ...shadow(dark), shadowOpacity: 0.08, elevation: 1 }]}
          >
            <Txt style={{ fontFamily: font.semibold, fontSize: 12, letterSpacing: 0.8, color: active ? t.ink : t.muted }}>{o.label}</Txt>
          </Pressable>
        );
      })}
    </View>
  );
}
