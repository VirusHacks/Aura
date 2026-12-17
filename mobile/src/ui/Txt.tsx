import { Text, type TextProps, type TextStyle } from "react-native";
import { eyebrow, font } from "@/theme/tokens";
import { useTheme } from "@/theme/useTheme";

export type TxtVariant = "body" | "small" | "label" | "title" | "heading" | "display" | "number" | "mono";

const VARIANTS: Record<TxtVariant, TextStyle> = {
  body: { fontFamily: font.regular, fontSize: 15, lineHeight: 21 },
  small: { fontFamily: font.regular, fontSize: 13, lineHeight: 18 },
  label: eyebrow,
  title: { fontFamily: font.semibold, fontSize: 17, lineHeight: 22 },
  heading: { fontFamily: font.semibold, fontSize: 24, lineHeight: 30, letterSpacing: -0.3 },
  display: { fontFamily: font.bold, fontSize: 64, lineHeight: 68, letterSpacing: -2, fontVariant: ["tabular-nums"] },
  number: { fontFamily: font.bold, fontSize: 30, lineHeight: 34, letterSpacing: -0.6, fontVariant: ["tabular-nums"] },
  mono: { fontFamily: font.mono, fontSize: 12, letterSpacing: 0.2 },
};

/** Text in the website's type scale. `tone` picks a palette colour. */
export function Txt({ variant = "body", tone, style, ...props }: TextProps & { variant?: TxtVariant; tone?: "ink" | "ink2" | "muted" | "faint" | "accent" }) {
  const { t } = useTheme();
  const fallback = variant === "label" || variant === "small" ? t.muted : t.ink;
  return <Text {...props} style={[VARIANTS[variant], { color: tone ? t[tone] : fallback }, style]} />;
}
