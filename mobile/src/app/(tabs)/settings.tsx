import Constants from "expo-constants";
import { router } from "expo-router";
import { ExternalLink } from "lucide-react-native";
import { useEffect, useState } from "react";
import { Linking, Pressable, TextInput, View } from "react-native";
import type { AlertPreferences } from "@aura/types/api";
import { CITIES, CITY_IDS, type CityId } from "@aura/lib/cities/registry";
import { air, api, settings, useAir, useSettings } from "@/state/app";
import { signOut } from "@/state/auth";
import { useSession } from "@/state/session";
import { font } from "@/theme/tokens";
import { useTheme } from "@/theme/useTheme";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { Screen } from "@/ui/Screen";
import { Segmented } from "@/ui/Segmented";
import { SettingRow, Toggle } from "@/ui/SettingRow";
import { Txt } from "@/ui/Txt";
import type { Appearance } from "@/store/settings";

const WEBSITE = (Constants.expoConfig?.extra?.webUrl as string | undefined) ?? "https://bmad7lp4cp7i3yxud5igrpmmlm0oosbf.lambda-url.ap-south-1.on.aws";
const THRESHOLDS: { value: AlertPreferences["threshold"]; label: string }[] = [
  { value: "Moderate", label: "Moderate" },
  { value: "Poor", label: "Poor" },
  { value: "Very Poor", label: "V. Poor" },
];

export default function SettingsTab() {
  const { t } = useTheme();
  const city = useAir((s) => s.city);
  const appearance = useSettings((s) => s.appearance);
  const apiOverride = useSettings((s) => s.apiOverride);
  const apiUrl = useSettings((s) => s.apiUrl);
  const signedIn = useSession((s) => s.status === "signed-in");
  const email = useSession((s) => s.email);
  const pushConfigured = Boolean(Constants.expoConfig?.extra?.pushConfigured);
  const [prefs, setPrefs] = useState<AlertPreferences | null>(null);
  const [prefsError, setPrefsError] = useState<string | null>(null);
  const [server, setServer] = useState(apiOverride ?? "");

  useEffect(() => {
    if (!signedIn) return;
    api
      .preferences()
      .then(setPrefs)
      .catch((e: Error) => setPrefsError(e.message));
  }, [signedIn]);

  const update = (patch: Partial<AlertPreferences>) => {
    if (!prefs) return;
    const next = { ...prefs, ...patch };
    setPrefs(next);
    api
      .savePreferences(next)
      .then(setPrefs)
      .catch((e: Error) => setPrefsError(e.message));
  };

  return (
    <Screen>
      <Card>
        <Txt variant="label">Account</Txt>
        {signedIn ? (
          <>
            <SettingRow title={email ?? "Signed in"} detail="Your trips, alerts and preferences sync with the website and the watch." last />
            <Button label="Sign out" kind="secondary" onPress={() => void signOut()} />
          </>
        ) : (
          <>
            <Txt tone="ink2" style={{ marginTop: 8, marginBottom: 12 }}>
              Sign in to start trips, get alerts and keep your preferences.
            </Txt>
            <Button label="Sign in or create an account" onPress={() => router.push("/sign-in")} />
          </>
        )}
      </Card>

      <Card>
        <Txt variant="label">City</Txt>
        <View style={{ marginTop: 10 }}>
          <Segmented<CityId> options={CITY_IDS.map((id) => ({ value: id, label: CITIES[id].name }))} value={city} onChange={(c) => void air.getState().setCity(c)} />
        </View>
        <Txt variant="label" style={{ marginTop: 18 }}>
          Appearance
        </Txt>
        <View style={{ marginTop: 10 }}>
          <Segmented<Appearance>
            options={[
              { value: "system", label: "System" },
              { value: "light", label: "Day" },
              { value: "dark", label: "Night" },
            ]}
            value={appearance}
            onChange={(a) => void settings.getState().setAppearance(a)}
          />
        </View>
      </Card>

      <Card>
        <Txt variant="label">Alerts</Txt>
        {!signedIn ? (
          <Txt variant="small" style={{ marginTop: 8 }}>
            Sign in to choose when Aura warns you.
          </Txt>
        ) : !prefs ? (
          <Txt variant="small" style={{ marginTop: 8 }}>
            {prefsError ?? "Loading your preferences…"}
          </Txt>
        ) : (
          <>
            <SettingRow title="Alerts" detail="Warn me during trips" right={<Toggle label="Alerts" value={prefs.alertsEnabled} onChange={(v) => update({ alertsEnabled: v })} />} />
            <View style={{ paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: t.line, gap: 10 }}>
              <Txt style={{ fontFamily: font.medium }}>Warn me from</Txt>
              <Segmented options={THRESHOLDS} value={prefs.threshold} onChange={(v) => update({ threshold: v })} />
            </View>
            <SettingRow
              title="Sensitive group"
              detail="Asthma, heart disease, pregnancy, children, older adults: warn one category earlier."
              right={<Toggle label="Sensitive group" value={prefs.sensitiveGroup} onChange={(v) => update({ sensitiveGroup: v })} />}
            />
            <SettingRow title="Look ahead" detail="Warn about the next zone on my route, before I get there." right={<Toggle label="Look ahead" value={prefs.lookAhead} onChange={(v) => update({ lookAhead: v })} />} last />
          </>
        )}
        <SettingRow
          title="Push notifications"
          detail={pushConfigured ? "Alerts reach you even when Aura is closed." : "This build has no Firebase setup: alerts show while Aura is open."}
          last
        />
      </Card>

      <Card>
        <Txt variant="label">Data and honesty</Txt>
        <Txt tone="ink2" style={{ marginTop: 8 }}>
          Readings come from CPCB / DPCC monitoring stations and OpenAQ, with the CAMS atmospheric model where no station is near. Every value says how it was obtained: OBSERVED, ESTIMATED, MODELLED, CACHED or UNAVAILABLE. A zone without data is never shown as clean air.
        </Txt>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 18, marginTop: 12 }}>
          <Pressable accessibilityRole="button" onPress={() => router.navigate("/city3d")}>
            <Txt variant="label" tone="accent">
              See the city in 3D
            </Txt>
          </Pressable>
          <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(WEBSITE)} style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <Txt variant="label" tone="accent">
              Aura on the web
            </Txt>
            <ExternalLink size={14} color={t.accent} />
          </Pressable>
        </View>
      </Card>

      {(__DEV__ || apiOverride) && (
        <Card>
          <Txt variant="label">Developer</Txt>
          <Txt variant="small" style={{ marginTop: 6 }}>
            API server: {apiUrl}
          </Txt>
          <TextInput
            value={server}
            onChangeText={setServer}
            placeholder="http://10.0.2.2:8787"
            placeholderTextColor={t.faint}
            autoCapitalize="none"
            autoCorrect={false}
            style={{ marginTop: 10, height: 44, borderRadius: 10, paddingHorizontal: 12, fontFamily: font.mono, fontSize: 13, color: t.ink, backgroundColor: t.hover, borderWidth: 1, borderColor: t.line }}
          />
          <View style={{ flexDirection: "row", gap: 10, marginTop: 10 }}>
            <View style={{ flex: 1 }}>
              <Button label="Use" kind="secondary" onPress={() => void settings.getState().setApiOverride(server).then(() => air.getState().refresh())} />
            </View>
            <View style={{ flex: 1 }}>
              <Button
                label="Reset"
                kind="quiet"
                onPress={() => {
                  setServer("");
                  void settings.getState().setApiOverride(null).then(() => air.getState().refresh());
                }}
              />
            </View>
          </View>
        </Card>
      )}

      <Txt variant="small" style={{ textAlign: "center" }}>
        Aura {Constants.expoConfig?.version} · Air intelligence for Delhi and Mumbai
      </Txt>
    </Screen>
  );
}
