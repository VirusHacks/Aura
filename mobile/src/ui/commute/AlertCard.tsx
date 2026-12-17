import { TriangleAlert } from "lucide-react-native";
import { View } from "react-native";
import { getAqiBand } from "@aura/lib/aqi";
import type { PollutionAlert } from "@aura/types/api";
import { alertTitle } from "@/state/notify";
import { Button } from "../Button";
import { Card } from "../Card";
import { Txt } from "../Txt";

/** The latest trip alert, in the band colour, with the way out. */
export function AlertCard({ alert, onRoutes, busy }: { alert: PollutionAlert; onRoutes: () => void; busy: boolean }) {
  const band = getAqiBand(alert.aqi);
  return (
    <Card style={{ borderColor: band.color, borderWidth: 1.5 }}>
      <View style={{ flexDirection: "row", gap: 12, alignItems: "flex-start" }}>
        <View style={{ width: 40, height: 40, borderRadius: 11, backgroundColor: band.color, alignItems: "center", justifyContent: "center" }}>
          <TriangleAlert size={20} color={band.ink} />
        </View>
        <View style={{ flex: 1 }}>
          <Txt variant="label" style={{ color: band.color }}>
            {alertTitle(alert)}
          </Txt>
          <Txt variant="title" style={{ marginTop: 2 }}>
            {alert.zoneName} · AQI {alert.aqi}
          </Txt>
          <Txt variant="small" tone="ink2" style={{ marginTop: 4 }}>
            {band.advice}
          </Txt>
        </View>
      </View>
      <View style={{ marginTop: 12 }}>
        <Button label="Find a cleaner route" onPress={onRoutes} busy={busy} />
      </View>
    </Card>
  );
}
