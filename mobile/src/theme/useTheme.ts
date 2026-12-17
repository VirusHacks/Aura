import { useColorScheme } from "react-native";
import { useSettings } from "@/state/app";
import { type Palette, dark, light } from "./tokens";

/** The palette for the current appearance (Settings → Appearance, default: follow the system). */
export function useTheme(): { t: Palette; dark: boolean } {
  const scheme = useColorScheme();
  const appearance = useSettings((s) => s.appearance);
  const isDark = appearance === "system" ? scheme === "dark" : appearance === "dark";
  return { t: isDark ? dark : light, dark: isDark };
}
