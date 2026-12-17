/**
 * The 3D city: the website's own mobile 3D map (Delhi or Mumbai) inside the
 * app, so it looks and behaves exactly like the mobile website. The app keeps
 * the city in step both ways, keeps the page alive across tab switches, and
 * replaces browser chrome with native loading, error and back handling.
 */
import { StatusBar } from "expo-status-bar";
import { useFocusEffect, useIsFocused } from "expo-router";
import { CloudOff } from "lucide-react-native";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BackHandler, Linking, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { WebView, type WebViewMessageEvent } from "react-native-webview";
import { CITIES, type CityId } from "@aura/lib/cities/registry";
import { PATH_REPORTER, cityFromPath, isInsideSite, mapUrl } from "@/lib/web3d";
import { air, useAir } from "@/state/app";
import { useWebBase } from "@/state/web";
import { font, light } from "@/theme/tokens";
import { AuraMark } from "@/ui/AuraMark";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { Txt } from "@/ui/Txt";

// react-native-webview defaults its extra-props parameter to `undefined`, which React 19's
// types intersect to `never`; instantiating it with `object` restores the real props.
const SiteView = WebView<object>;

/** The website's page background (app/globals.css body), shown around the page and while it loads. */
const SITE_BG = light.bg;

export default function City3DTab() {
  const insets = useSafeAreaInsets();
  const focused = useIsFocused();
  const city = useAir((s) => s.city);
  const base = useWebBase();
  const web = useRef<WebView<object>>(null);
  const pageCity = useRef<CityId | null>(null);
  const canGoBack = useRef(false);
  const [progress, setProgress] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The first page follows the app's city; later city changes navigate the page (no remount, so no flash).
  const [start] = useState(() => ({ city }));
  const source = useMemo(() => (base ? { uri: mapUrl(base, start.city) } : null), [base, start.city]);

  const open = useCallback(
    (c: CityId) => {
      if (!base) return;
      pageCity.current = c;
      setError(null);
      setLoaded(false);
      setProgress(0);
      web.current?.injectJavaScript(`location.assign(${JSON.stringify(mapUrl(base, c))}); true;`);
    },
    [base],
  );

  // App → page: the city switch in the header (or Settings) changes the 3D city.
  useEffect(() => {
    if (pageCity.current && pageCity.current !== city) open(city);
  }, [city, open]);

  // Page → app: the website's own city menu changes the app's city; other pages lead back to the map.
  const onMessage = (e: WebViewMessageEvent) => {
    let msg: { type?: string; path?: string };
    try {
      msg = JSON.parse(e.nativeEvent.data);
    } catch {
      return;
    }
    if (msg.type !== "path" || typeof msg.path !== "string") return;
    const c = cityFromPath(msg.path);
    if (!c) return open(air.getState().city);
    pageCity.current = c;
    if (c !== air.getState().city) void air.getState().setCity(c);
  };

  // Android back goes back inside the 3D view first.
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener("hardwareBackPress", () => {
        if (!canGoBack.current) return false;
        web.current?.goBack();
        return true;
      });
      return () => sub.remove();
    }, []),
  );

  const retry = () => {
    setError(null);
    setLoaded(false);
    setProgress(0);
    web.current?.reload();
  };

  return (
    <View style={{ flex: 1, backgroundColor: SITE_BG, paddingTop: insets.top }}>
      {focused && <StatusBar style="dark" />}
      {source && (
        <SiteView
          ref={web}
          source={source}
          style={{ flex: 1, backgroundColor: SITE_BG }}
          containerStyle={{ backgroundColor: SITE_BG }}
          injectedJavaScript={PATH_REPORTER}
          onMessage={onMessage}
          onLoadProgress={(e) => setProgress(e.nativeEvent.progress)}
          onLoadEnd={() => setLoaded(true)}
          onNavigationStateChange={(s) => (canGoBack.current = s.canGoBack)}
          onShouldStartLoadWithRequest={(req) => {
            if (isInsideSite(req.url, base!)) return true;
            void Linking.openURL(req.url);
            return false;
          }}
          onError={() => setError("Can't reach the 3D city. Check your connection and try again.")}
          onHttpError={(e) => {
            // Main page only: a missing city page (e.g. a server without the Mumbai 3D city yet) or a server error.
            const status = e.nativeEvent.statusCode;
            const name = CITIES[pageCity.current ?? city].name;
            setError(status === 404 ? `${name} in 3D isn't available on this server yet.` : "The 3D city isn't available right now. Try again in a moment.");
          }}
          onContentProcessDidTerminate={retry}
          onRenderProcessGone={() => {
            // Android killed the page (low memory): start it again rather than show a blank screen.
            retry();
            return true;
          }}
          androidLayerType="hardware"
          setSupportMultipleWindows={false}
          overScrollMode="never"
          bounces={false}
          javaScriptEnabled
          domStorageEnabled
          allowsInlineMediaPlayback
          textZoom={100}
          webviewDebuggingEnabled={__DEV__}
          applicationNameForUserAgent="AuraAndroid/1.0"
        />
      )}

      {(!source || !loaded) && !error && (
        <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, top: insets.top, bottom: 0, alignItems: "center", justifyContent: "center", backgroundColor: SITE_BG, gap: 14 }}>
          <AuraMark size={56} />
          <Txt style={{ fontFamily: font.semibold, fontSize: 17, letterSpacing: 3.2, color: light.ink }}>AURA</Txt>
          <Txt variant="label" style={{ color: light.muted }}>
            Loading {CITIES[city].name} in 3D
          </Txt>
          <View style={{ width: 180, height: 4, borderRadius: 2, backgroundColor: light.line, overflow: "hidden" }}>
            <View style={{ width: `${Math.max(6, Math.round(progress * 100))}%`, height: 4, backgroundColor: light.accent }} />
          </View>
        </View>
      )}

      {error && (
        <View style={{ position: "absolute", left: 0, right: 0, top: insets.top, bottom: 0, backgroundColor: SITE_BG, paddingHorizontal: 12, paddingTop: 80 }}>
          <Card style={{ alignItems: "center", gap: 10 }}>
            <CloudOff size={28} color={light.amber} />
            <Txt variant="title" style={{ textAlign: "center" }}>
              {error}
            </Txt>
            <Txt variant="small" style={{ textAlign: "center" }}>
              The Air and Map tabs still show {`${CITIES[city].name}'s`} air.
            </Txt>
            <View style={{ alignSelf: "stretch", marginTop: 4 }}>
              <Button label="Try again" onPress={retry} />
            </View>
          </Card>
        </View>
      )}
    </View>
  );
}
