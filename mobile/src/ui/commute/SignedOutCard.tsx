import { router } from "expo-router";
import { BellRing, Route, ShieldCheck } from "lucide-react-native";
import { View } from "react-native";
import { useTheme } from "@/theme/useTheme";
import { Button } from "../Button";
import { Card } from "../Card";
import { Txt } from "../Txt";

/** Why the commute needs an account, and the way in. */
export function SignedOutCard() {
  const { t } = useTheme();
  const points = [
    { icon: <BellRing size={18} color={t.accent} />, text: "A warning before you walk into poor air on your route." },
    { icon: <Route size={18} color={t.accent} />, text: "A cleaner route, with how much less you breathe in and the extra minutes." },
    { icon: <ShieldCheck size={18} color={t.accent} />, text: "Your trips stay yours: we keep the zone you are in, not a trail of where you went." },
  ];
  return (
    <Card>
      <Txt variant="label">Commute</Txt>
      <Txt variant="heading" style={{ marginTop: 6 }}>
        Plan a safer commute
      </Txt>
      <View style={{ gap: 12, marginTop: 14 }}>
        {points.map((p) => (
          <View key={p.text} style={{ flexDirection: "row", gap: 12, alignItems: "flex-start" }}>
            <View style={{ width: 32, height: 32, borderRadius: 9, backgroundColor: t.accentSoft, alignItems: "center", justifyContent: "center" }}>{p.icon}</View>
            <Txt tone="ink2" style={{ flex: 1 }}>
              {p.text}
            </Txt>
          </View>
        ))}
      </View>
      <View style={{ marginTop: 18 }}>
        <Button label="Sign in or create an account" onPress={() => router.push("/sign-in")} />
      </View>
      <Txt variant="small" style={{ marginTop: 10, textAlign: "center" }}>
        The same Aura account works on the website and the watch.
      </Txt>
    </Card>
  );
}
