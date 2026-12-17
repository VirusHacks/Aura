/**
 * The website's design tokens (app/globals.css, :root and [data-lighting="night"]),
 * so the app reads as the same product.
 */
export interface Palette {
  ink: string;
  ink2: string;
  muted: string;
  faint: string;
  panel: string;
  panelSolid: string;
  line: string;
  lineStrong: string;
  hover: string;
  accent: string;
  accentStrong: string;
  accentSoft: string;
  amber: string;
  amberSoft: string;
  chartGrid: string;
  /** Page background behind the panels (the website's sand ground / night sky). */
  bg: string;
  /** Status green used by the website's "Measured" pill. */
  good: string;
}

export const light: Palette = {
  ink: "#141920",
  ink2: "#3a4250",
  muted: "#6b7381",
  faint: "#9aa1ab",
  panel: "rgba(252, 252, 250, 0.92)",
  panelSolid: "#fbfaf8",
  line: "rgba(20, 25, 32, 0.08)",
  lineStrong: "rgba(20, 25, 32, 0.14)",
  hover: "rgba(20, 25, 32, 0.045)",
  accent: "#0e7490",
  accentStrong: "#0b5c73",
  accentSoft: "rgba(14, 116, 144, 0.1)",
  amber: "#a16207",
  amberSoft: "rgba(217, 119, 6, 0.12)",
  chartGrid: "rgba(20, 25, 32, 0.07)",
  bg: "#e8e3d8",
  good: "#2f9e44",
};

export const dark: Palette = {
  ink: "#e9eef5",
  ink2: "#c3ccd8",
  muted: "#8d9aab",
  faint: "#66738a",
  panel: "rgba(13, 19, 31, 0.9)",
  panelSolid: "#111827",
  line: "rgba(255, 255, 255, 0.08)",
  lineStrong: "rgba(255, 255, 255, 0.15)",
  hover: "rgba(255, 255, 255, 0.06)",
  accent: "#38c7e8",
  accentStrong: "#7ddcf2",
  accentSoft: "rgba(56, 199, 232, 0.14)",
  amber: "#f5b544",
  amberSoft: "rgba(245, 181, 68, 0.14)",
  chartGrid: "rgba(255, 255, 255, 0.08)",
  bg: "#0b1220",
  good: "#51cf66",
};

export const radius = 14;

export const font = {
  regular: "Geist_400Regular",
  medium: "Geist_500Medium",
  semibold: "Geist_600SemiBold",
  bold: "Geist_700Bold",
  mono: "GeistMono_500Medium",
  monoBold: "GeistMono_600SemiBold",
} as const;

/** The website's spaced-out capital label (.aq-eyebrow): 10–11 px, wide tracking. */
export const eyebrow = { fontFamily: font.semibold, fontSize: 11, letterSpacing: 1.4, textTransform: "uppercase" as const };

export function shadow(darkMode: boolean) {
  return darkMode
    ? { shadowColor: "#000", shadowOpacity: 0.45, shadowRadius: 18, shadowOffset: { width: 0, height: 10 }, elevation: 6 }
    : { shadowColor: "#1c2430", shadowOpacity: 0.16, shadowRadius: 18, shadowOffset: { width: 0, height: 10 }, elevation: 3 };
}
