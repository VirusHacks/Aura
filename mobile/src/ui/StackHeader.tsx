import { router } from "expo-router";
import { ChevronLeft } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@/theme/useTheme";
import { Txt } from "./Txt";

/** Back button and title for screens pushed over the tabs. */
export function StackHeader({ title, eyebrow }: { title: string; eyebrow?: string }) {
  const { t } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={{ paddingTop: insets.top + 6, paddingHorizontal: 8, paddingBottom: 8, flexDirection: "row", alignItems: "center", gap: 4 }}>
      <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} hitSlop={10} style={{ padding: 6 }}>
        <ChevronLeft size={26} color={t.ink} />
      </Pressable>
      <View style={{ flex: 1 }}>
        {eyebrow && <Txt variant="label">{eyebrow}</Txt>}
        <Txt variant="title" numberOfLines={1} style={{ fontSize: 19 }}>
          {title}
        </Txt>
      </View>
    </View>
  );
}
