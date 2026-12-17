import { ChevronDown, Check } from "lucide-react-native";
import { useState } from "react";
import { Modal, Pressable, View } from "react-native";
import { CITIES, CITY_IDS } from "@aura/lib/cities/registry";
import { air, useAir } from "@/state/app";
import { font } from "@/theme/tokens";
import { useTheme } from "@/theme/useTheme";
import { Card } from "./Card";
import { Txt } from "./Txt";

/** "Delhi ▾": the website's city menu, as a small sheet. */
export function CitySwitcher() {
  const { t } = useTheme();
  const city = useAir((s) => s.city);
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`City: ${CITIES[city].name}. Switch city`}
        onPress={() => setOpen(true)}
        hitSlop={8}
        style={{ flexDirection: "row", alignItems: "center", gap: 4, paddingVertical: 4 }}
      >
        <Txt style={{ fontFamily: font.semibold, fontSize: 15 }}>{CITIES[city].name}</Txt>
        <ChevronDown size={16} color={t.ink2} />
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={{ flex: 1, backgroundColor: "rgba(10,14,20,0.35)", justifyContent: "flex-start", paddingTop: 96, paddingHorizontal: 16 }} onPress={() => setOpen(false)}>
          <Card padded={false} style={{ paddingVertical: 6 }}>
            <Txt variant="label" style={{ paddingHorizontal: 16, paddingTop: 10, paddingBottom: 6 }}>
              Switch city
            </Txt>
            {CITY_IDS.map((id) => (
              <Pressable
                key={id}
                accessibilityRole="button"
                onPress={() => {
                  setOpen(false);
                  void air.getState().setCity(id);
                }}
                style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingVertical: 14, backgroundColor: pressed ? t.hover : "transparent" })}
              >
                <View style={{ flex: 1 }}>
                  <Txt variant="title">{CITIES[id].name}</Txt>
                  <Txt variant="label" style={{ fontSize: 9.5, marginTop: 2 }}>
                    {CITIES[id].tagline}
                  </Txt>
                </View>
                {id === city && <Check size={18} color={t.accent} />}
              </Pressable>
            ))}
          </Card>
        </Pressable>
      </Modal>
    </>
  );
}
