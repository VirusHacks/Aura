import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, View } from "react-native";
import { font } from "@/theme/tokens";
import { useTheme } from "@/theme/useTheme";
import { Txt } from "./Txt";

/** Primary (teal), secondary (outlined) and quiet buttons in the website's style. */
export function Button({ label, onPress, kind = "primary", icon, busy, disabled }: { label: string; onPress: () => void; kind?: "primary" | "secondary" | "quiet"; icon?: ReactNode; busy?: boolean; disabled?: boolean }) {
  const { t, dark } = useTheme();
  const primary = kind === "primary";
  const off = disabled || busy;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: off, busy }}
      disabled={off}
      onPress={onPress}
      style={({ pressed }) => ({
        height: 46,
        borderRadius: 12,
        paddingHorizontal: 16,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 8,
        opacity: off ? 0.55 : pressed ? 0.85 : 1,
        backgroundColor: primary ? t.accent : kind === "secondary" ? t.panelSolid : "transparent",
        borderWidth: kind === "secondary" ? 1 : 0,
        borderColor: t.lineStrong,
      })}
    >
      {busy ? <ActivityIndicator color={primary ? (dark ? "#0b1220" : "#fff") : t.accent} /> : icon}
      <View>
        <Txt style={{ fontFamily: font.semibold, fontSize: 15, color: primary ? (dark ? "#0b1220" : "#ffffff") : kind === "quiet" ? t.accent : t.ink }}>{label}</Txt>
      </View>
    </Pressable>
  );
}
