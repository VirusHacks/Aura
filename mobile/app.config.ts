import { existsSync } from "node:fs";
import type { ConfigContext, ExpoConfig } from "expo/config";

/** Production API (ap-south-1). Override with EXPO_PUBLIC_API_URL, e.g. http://10.0.2.2:8787 for the local dev server. */
export const DEFAULT_API_URL = "https://orhskhz6q9.execute-api.ap-south-1.amazonaws.com";
/** The website, whose 3D map the 3D tab shows. The API's client-config can point elsewhere (e.g. a local website). */
export const DEFAULT_WEB_URL = "https://bmad7lp4cp7i3yxud5igrpmmlm0oosbf.lambda-url.ap-south-1.on.aws";

// Firebase Cloud Messaging is configured per developer (see README). Without the
// file the app still builds and runs, with push notifications off.
const googleServicesFile = existsSync("./google-services.json") ? "./google-services.json" : undefined;

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: "Aura",
  slug: "aura",
  scheme: "aura",
  version: "1.0.0",
  orientation: "portrait",
  icon: "./assets/images/icon.png",
  userInterfaceStyle: "automatic",
  backgroundColor: "#e8e3d8",
  android: {
    package: "in.aura.app",
    versionCode: 1,
    adaptiveIcon: {
      backgroundColor: "#fbfaf8",
      foregroundImage: "./assets/images/android-icon-foreground.png",
      backgroundImage: "./assets/images/android-icon-background.png",
      monochromeImage: "./assets/images/android-icon-monochrome.png",
    },
    predictiveBackGestureEnabled: false,
    ...(googleServicesFile ? { googleServicesFile } : {}),
  },
  web: { favicon: "./assets/images/favicon.png" },
  plugins: [
    "expo-router",
    "expo-secure-store",
    "@maplibre/maplibre-react-native",
    [
      "expo-splash-screen",
      {
        image: "./assets/images/splash-icon.png",
        imageWidth: 96,
        backgroundColor: "#e8e3d8",
        dark: { image: "./assets/images/splash-icon.png", backgroundColor: "#0b1220" },
      },
    ],
    ["expo-location", { locationWhenInUsePermission: "Aura uses your location to show the air in the zone you are in and to warn you during a trip." }],
    ["expo-notifications", { color: "#0e7490", icon: "./assets/images/android-icon-monochrome.png" }],
  ],
  experiments: { typedRoutes: true, reactCompiler: true },
  extra: {
    apiUrl: process.env.EXPO_PUBLIC_API_URL ?? DEFAULT_API_URL,
    webUrl: process.env.EXPO_PUBLIC_WEB_URL ?? DEFAULT_WEB_URL,
    pushConfigured: Boolean(googleServicesFile),
  },
});
