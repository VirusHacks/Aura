import { View, type ViewProps } from "react-native";
import { radius, shadow } from "@/theme/tokens";
import { useTheme } from "@/theme/useTheme";

/** The website's frosted panel (.aq-panel): soft paper, hairline border, long soft shadow. */
export function Card({ style, padded = true, ...props }: ViewProps & { padded?: boolean }) {
  const { t, dark } = useTheme();
  return (
    <View
      {...props}
      style={[
        { backgroundColor: t.panelSolid, borderColor: t.line, borderWidth: 1, borderRadius: radius, padding: padded ? 16 : 0 },
        shadow(dark),
        style,
      ]}
    />
  );
}
