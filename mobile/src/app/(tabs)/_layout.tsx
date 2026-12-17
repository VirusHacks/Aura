import { Tabs } from "expo-router";
import { Box, Map as MapIcon, Route, Settings, Wind } from "lucide-react-native";
import { font } from "@/theme/tokens";
import { useTheme } from "@/theme/useTheme";

export default function TabLayout() {
  const { t } = useTheme();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: t.accent,
        tabBarInactiveTintColor: t.muted,
        tabBarStyle: { backgroundColor: t.panelSolid, borderTopColor: t.line, height: 64, paddingTop: 6 },
        tabBarLabelStyle: { fontFamily: font.semibold, fontSize: 10.5, letterSpacing: 0.8, textTransform: "uppercase" },
      }}
    >
      <Tabs.Screen name="index" options={{ title: "Air", tabBarIcon: ({ color, size }) => <Wind color={color} size={size} /> }} />
      <Tabs.Screen name="map" options={{ title: "Map", tabBarIcon: ({ color, size }) => <MapIcon color={color} size={size} /> }} />
      <Tabs.Screen name="city3d" options={{ title: "3D", tabBarIcon: ({ color, size }) => <Box color={color} size={size} /> }} />
      <Tabs.Screen name="commute" options={{ title: "Commute", tabBarIcon: ({ color, size }) => <Route color={color} size={size} /> }} />
      <Tabs.Screen name="settings" options={{ title: "Settings", tabBarIcon: ({ color, size }) => <Settings color={color} size={size} /> }} />
    </Tabs>
  );
}
