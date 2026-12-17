import type { ReactNode } from "react";
import { RefreshControl, ScrollView, View } from "react-native";
import { useTheme } from "@/theme/useTheme";
import { Header } from "./Header";

/** A tab screen: the sand page, the header, and scrolling content with pull-to-refresh. */
export function Screen({ children, onRefresh, refreshing = false, scroll = true }: { children: ReactNode; onRefresh?: () => void; refreshing?: boolean; scroll?: boolean }) {
  const { t } = useTheme();
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Header />
      {scroll ? (
        <ScrollView
          contentContainerStyle={{ paddingHorizontal: 12, paddingBottom: 32, gap: 12 }}
          refreshControl={onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={t.accent} colors={[t.accent]} /> : undefined}
        >
          {children}
        </ScrollView>
      ) : (
        <View style={{ flex: 1 }}>{children}</View>
      )}
    </View>
  );
}
