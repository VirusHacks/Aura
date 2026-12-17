import Svg, { Circle, Path } from "react-native-svg";
import { useTheme } from "@/theme/useTheme";

/** The Aura mark from the website header: a ring with two air waves. */
export function AuraMark({ size = 28 }: { size?: number }) {
  const { t } = useTheme();
  return (
    <Svg width={size} height={size} viewBox="0 0 26 26">
      <Circle cx={13} cy={13} r={11.5} fill="none" stroke={t.accent} strokeWidth={1.6} />
      <Path d="M5 15.5c2.4-2.6 4.6-2.6 7 0s4.6 2.6 7 0" fill="none" stroke={t.accent} strokeWidth={1.6} strokeLinecap="round" />
      <Path d="M7 10.5c2-2 4-2 6 0s4 2 6 0" fill="none" stroke={t.ink} strokeWidth={1.6} strokeLinecap="round" opacity={0.55} />
    </Svg>
  );
}
