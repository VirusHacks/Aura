import type { ReactNode } from "react";
import { Switch, View } from "react-native";
import { useTheme } from "@/theme/useTheme";
import { Txt } from "./Txt";

export function SettingRow({ title, detail, right, last }: { title: string; detail?: string; right?: ReactNode; last?: boolean }) {
  const { t } = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, borderBottomWidth: last ? 0 : 1, borderBottomColor: t.line }}>
      <View style={{ flex: 1 }}>
        <Txt style={{ fontFamily: "Geist_500Medium" }}>{title}</Txt>
        {detail && <Txt variant="small">{detail}</Txt>}
      </View>
      {right}
    </View>
  );
}

export function Toggle({ value, onChange, label }: { value: boolean; onChange: (v: boolean) => void; label: string }) {
  const { t } = useTheme();
  return <Switch accessibilityLabel={label} value={value} onValueChange={onChange} trackColor={{ true: t.accent, false: t.lineStrong }} thumbColor="#ffffff" />;
}
