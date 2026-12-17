import { View } from "react-native";
import { PROVENANCE_INFO, type Provenance } from "@aura/lib/cities/mumbai-air";
import { font } from "@/theme/tokens";
import { Txt } from "./Txt";

/** How a value was obtained, with the website's colours and wording (OBSERVED, MODELLED…). */
export function ProvenancePill({ provenance }: { provenance: Provenance }) {
  const info = PROVENANCE_INFO[provenance];
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 5, alignSelf: "flex-start", paddingHorizontal: 8, height: 22, borderRadius: 999, backgroundColor: `${info.color}1c` }}>
      <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: info.color }} />
      <Txt style={{ fontFamily: font.semibold, fontSize: 10.5, letterSpacing: 0.8, color: info.color }}>{provenance}</Txt>
    </View>
  );
}
