# Aura Android App Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An Android app in `mobile/` (Air, Map, Commute and Settings tabs, Zones, Android sign-in and FCM push) that reuses the website's TypeScript and looks like the website.

**Architecture:** An Expo SDK 58 / expo-router app. Metro watches the repo root, so the app imports `lib/`, `data/` and `types/` through `@aura/*`. Pure logic lives in `mobile/src/lib` (tested with Vitest) and screens in `mobile/app`. The backend gains an Android Cognito client and FCM delivery through SNS.

**Tech Stack:** Expo 58, React Native 0.89, expo-router, zustand, @maplibre/maplibre-react-native (OpenFreeMap styles), react-native-svg, lucide-react-native, expo-location, expo-notifications, expo-secure-store, AsyncStorage, Vitest, and AWS CDK for the backend parts.

**Spec:** `docs/superpowers/specs/2026-12-17-android-app-design.md`

## Global Constraints

- App id `in.aura.app`, display name "Aura". Default API `https://orhskhz6q9.execute-api.ap-south-1.amazonaws.com`, overridable by `EXPO_PUBLIC_API_URL`.
- Shared code is imported from the repo, never copied. Only pure modules are allowed (no `next`, DOM, three, zustand-web stores).
- Tokens are copied verbatim from `app/globals.css` (day and night). AQI colours and advice come from `lib/aqi.ts`.
- Value labels come only from `zonesFromSnapshot` (`lib/cities/mumbai-air.ts`). UNAVAILABLE is never drawn in a band colour.
- Status: LIVE when the snapshot is under 90 min old (`STALE_AFTER_MS`); CACHED when older or from the device cache; UNAVAILABLE when there is none.
- No API keys or paid services are required to build or run.
- Builds use JDK 21: `JAVA_HOME=/opt/homebrew/opt/openjdk@21`.
- Pure logic is tested first with Vitest (`cd mobile && npx vitest run`). Screens are verified by screenshots on the emulator (`Medium_Phone_API_37.0`).

## Review Focus

1. **Location permission denied, or a fix outside both cities.** The Air tab shows the city centre with a clear note, never an error screen. Test in Task 2 (`nearMe`).
2. **No network on first launch** (empty cache). The app shows UNAVAILABLE with a retry, not a spinner forever. Test in Task 2 (`loadCity` with a failing fetch and empty cache).
3. **Switching city mid-request.** A slow Delhi response must not overwrite Mumbai's view. Test in Task 2 (the store ignores a response for a city that is no longer selected).
4. **The app is killed during a trip.** On reopen, the active trip is restored from `GET /v1/trips/active`. Test in Task 5 (`restoreTrip`).
5. **An expired access token mid-trip.** The client refreshes once and retries, and signs out if the refresh fails. Test in Task 8 (the API client with an expiring token).

---

### Task 1: Scaffold, shared code, theme and tab shell

**Files:** create `mobile/` with `package.json`, `app.config.ts`, `metro.config.js`, `babel.config.js`, `tsconfig.json`, `vitest.config.ts`, `app/_layout.tsx`, `app/(tabs)/_layout.tsx` (Air, Map, Commute, Settings placeholders), `src/theme/tokens.ts`, `src/theme/useTheme.ts`, `src/ui/AuraMark.tsx`, `src/ui/Header.tsx`, `src/lib/shared.test.ts`. Modify the root `tsconfig.json`, `eslint.config.mjs` and `vitest.config.mjs` to exclude `mobile/`.

**Interfaces:**
- `tokens.ts` exports `light` and `dark`, each `{ ink, ink2, muted, faint, panel, panelSolid, line, lineStrong, hover, accent, accentStrong, accentSoft, amber, amberSoft, bg, chartGrid }`, copied from `app/globals.css` (`bg` is `#e8e3d8` day and `#0b1220` night). Also `radius = 14`, and `font = { sans: "Geist_400Regular", medium: "Geist_500Medium", semibold: "Geist_600SemiBold", bold: "Geist_700Bold", mono: "GeistMono_500Medium" }`.
- `useTheme(): { t: typeof light; dark: boolean }`, following the appearance setting (system, light or dark).

- [ ] Write `src/lib/shared.test.ts`: it imports `getAqiBand` from `@aura/lib/aqi`, `MUMBAI_ZONES` from `@aura/data/mumbai-zones` and `CITIES` from `@aura/lib/cities/registry`, and asserts `getAqiBand(250).category === "Poor"`, `MUMBAI_ZONES.length === 51` and `CITIES.mumbai.name === "Mumbai"`. Run it: FAIL (no project).
- [ ] Scaffold with `create-expo-app` (default template, then trim). Install the stack, add `@aura/*` paths, and set Metro `watchFolders: [repoRoot]` and `nodeModulesPaths`. Run the test: PASS.
- [ ] Build the shell: tabs with lucide icons and a header (AuraMark, AURA wordmark, city tagline). Add `npx expo prebuild -p android` and the APK build script (`npm run apk`).
- [ ] Verify: `npx tsc --noEmit` is clean, the app launches on the emulator, and a screenshot shows the header and tabs.
- [ ] Commit: "feat(mobile): Expo app shell sharing the website's code and look"

### Task 2: Data core: API client, city view model, near-me, cache, store

**Files:** create `src/lib/api.ts`, `src/lib/cityView.ts`, `src/lib/nearMe.ts`, `src/lib/cache.ts`, `src/store/air.ts`, and tests `src/lib/api.test.ts`, `src/lib/cityView.test.ts`, `src/lib/nearMe.test.ts`, `src/store/air.test.ts`.

**Interfaces:**
- `createApi(opts: { baseUrl: string; fetchFn?: typeof fetch; getToken?: () => Promise<string | null>; onUnauthorized?: () => Promise<boolean> }): Api`. Methods: `live(city)`, `history(city, hours)`, then the trip, route and preferences calls (Task 5). Errors are `ApiError { status, message, code? }`; a timeout of 15 s is an `ApiError` with status 0.
- `zoneCatalog(city: CityId): CatalogZone[]`, where `CatalogZone = { id, name, region, lat, lon }` (Delhi from `DEMO_DATASET` + `ZONE_GEO`, Mumbai from `MUMBAI_ZONES`).
- `cityView(city, snapshot: LiveSnapshot | null, now: Date, fromCache: boolean): CityView`, where `CityView = { city, status: "LIVE" | "CACHED" | "UNAVAILABLE", generatedAt: string | null, zones: ViewZone[], kpis: CityKpis, weather }` and `ViewZone = CatalogZone & ZoneAir`. It uses `zonesFromSnapshot` and `cityKpis`.
- `nearMe(fix: GeoPoint | null, city: CityId): { zoneId: string; reason: "here" | "no-location" | "outside" }`. With no fix or outside the city, `zoneId` is the zone nearest the city centre.
- `useAir` store: `{ city, view, loading, error, setCity(city), refresh() }`. It persists the city and the last snapshot per city, and ignores a response whose city is no longer selected.

- [ ] Write the tests:
  - `cityView` labels a fresh snapshot LIVE, one older than 90 min CACHED, a cached one CACHED, and null UNAVAILABLE with every zone UNAVAILABLE.
  - `cityView` returns all 51 Mumbai zones and all 17 Delhi zones.
  - `nearMe` returns `here` within coverage, `outside` for Bengaluru, and `no-location` for null.
  - `api.live` builds `/v1/air/live?city=mumbai`, maps a 503 to an `ApiError`, and times out as status 0.
  - The store: a stale-city response is ignored (Review Focus 3), and an offline first launch gives UNAVAILABLE plus an error message (Review Focus 2).

  Run: FAIL.
- [ ] Implement. Run: PASS. Commit "feat(mobile): data core reusing the website's AQI and provenance logic"

### Task 3: Air tab

**Files:** create `app/(tabs)/index.tsx`, `src/ui/AqiTile.tsx`, `src/ui/StatusPill.tsx`, `src/ui/ProvenancePill.tsx`, `src/ui/KpiCards.tsx`, `src/ui/Sparkline.tsx`, `src/ui/Card.tsx`, `src/ui/CitySwitcher.tsx`, `src/lib/format.ts` (+ `format.test.ts`).

**Interfaces:** `timeAgo(iso, now): string` ("just now", "12 min ago", "3 h ago"); `forecastBars(zone): { hour: string; aqi: number }[]` (next 24 h).

- [ ] Test `timeAgo` and `forecastBars` (FAIL, then implement, then PASS).
- [ ] Build the screen as sketched in the spec, with pull-to-refresh, location permission on first open, and a "See all zones" link to `/zones`.
- [ ] Verify on the emulator: screenshots for Delhi and Mumbai, light and dark.
- [ ] Commit "feat(mobile): Air tab with near-me AQI, forecast and city KPIs"

### Task 4: Map tab, zone sheet, Zones list, zone detail

**Files:** create `app/(tabs)/map.tsx`, `app/zones/index.tsx`, `app/zones/[id].tsx`, `src/ui/ZoneSheet.tsx`, `src/ui/AqiPill.tsx`, `src/lib/mapStyle.ts` (+ test).

**Interfaces:** `mapStyleUrl(dark)` returns the OpenFreeMap positron or dark style URL. `circleColor(zone, metric)` gives the band colour, or `#9aa1ab` for UNAVAILABLE. `metricValue(zone, metric)` reuses `metricIndex` and `metricValue` from `mumbai-air`.

- [ ] Test `circleColor` (UNAVAILABLE is grey, AQI 250 is the Poor colour) and the metric switch. FAIL, then PASS.
- [ ] Build: the MapLibre map fitted to the city's zones; a circle per zone scaled to its radius; a pill marker with value and short label; a metric segmented control; tap to open the sheet; a locate-me button. Zones list sorted by AQI with search. Zone detail with the full panel (sources and stations).
- [ ] Verify on the emulator (screenshots). Commit "feat(mobile): zone map, list and detail"

### Task 5: Commute tab (signed-in flow, works against the dev server)

**Files:** create `app/(tabs)/commute.tsx`, `src/lib/trip.ts` (+ test), `src/store/trip.ts`, `src/lib/notify.ts`, and add the trip calls to `src/lib/api.ts`.

**Interfaces:**
- `shouldSend(last: { at: number; geo: GeoPoint } | null, now: number, geo: GeoPoint): boolean` (30 s or 75 m).
- `restoreTrip(api): Promise<TripStatusResponse | null>`.
- Store actions: `start(destinationZoneId)`, `pause()`, `resume()`, `end()`, `compareRoutes()`, `takeRoute(alternative)`.
- An alert in any response calls `notifyAlert(alert)` (a local notification with "Poor air ahead · {zone} {aqi}").

- [ ] Test `shouldSend` and `restoreTrip` (Review Focus 4). FAIL, then PASS.
- [ ] Build the screen: signed out → sign-in prompt card; signed in → destination picker → active trip card → routes card.
- [ ] Verify against `cloud` dev server with a dev token (`EXPO_PUBLIC_API_URL=http://10.0.2.2:8787`). Commit "feat(mobile): commute trips with alerts and cleaner routes"

### Task 6: Settings

**Files:** create `app/(tabs)/settings.tsx` and `src/store/settings.ts`.

- [ ] Build: city, appearance, alert preferences (GET and PUT `/v1/preferences` when signed in), account row (sign in / out), data sources, about, and the API server field in dev builds. Verify by screenshot. Commit "feat(mobile): settings"

### Task 7: Backend: Android sign-in client

**Files:** modify `cloud/lib/data-stack.ts` (`androidClient`), `cloud/lib/app-stack.ts` (JWT audience and env `COGNITO_ANDROID_CLIENT_ID`), `cloud/functions/app/context.ts`, `cloud/functions/app/public.ts`, and `types/api.ts` (`ClientConfig.cognito.androidClientId`). Test in `cloud/test/api.test.ts` and `cloud/test/stacks.test.ts` (if present; otherwise a synth assertion test).

- [ ] Write the tests: client-config exposes `androidClientId`; the synthesized template has a `UserPoolClient` named android with `ALLOW_USER_PASSWORD_AUTH`, and the authorizer audience includes it. FAIL, then PASS. Commit "feat(cloud): Cognito client for the Android app"

### Task 8: App sign-in

**Files:** create `src/lib/auth.ts` (+ test), `src/store/session.ts`, `app/sign-in.tsx`. Wire `getToken` and `onUnauthorized` into the API.

**Interfaces:** `cognitoCall(region, target, body, fetchFn)`; `signIn(email, password)`, `signUp`, `confirm`, `resend`, `refresh(refreshToken)`, and `signOut`. The refresh token lives in SecureStore.

- [ ] Test the request shapes, friendly error mapping, and refresh-once-then-sign-out on 401 (Review Focus 5). FAIL, then PASS.
- [ ] Build the screens (sign in / create account / confirm code), styled as the website's sign-in panel. Verify by screenshot. Commit "feat(mobile): sign in with Aura accounts"

### Task 9: Push through Firebase Cloud Messaging

**Files:**
- Backend: modify `cloud/functions/app/settings.ts` (`platform: "android"` with an FCM token), `cloud/functions/services/push.ts` (an FCM payload for Android), `cloud/functions/handlers/notifier.ts`, `cloud/lib/config.ts`, `cloud/lib/app-stack.ts` (`fcmPlatformArn` env and publish permission).
- App: `src/lib/push.ts`, and `app.config.ts` (`googleServicesFile` only when the file exists).
- Docs: `mobile/README.md` (Firebase setup).

- [ ] Backend tests: register an Android device with an FCM token (accepted; a hex APNs rule doesn't apply), the notifier sends an FCM-shaped message to Android endpoints and an APNs one to iOS. FAIL, then PASS.
- [ ] App: request notification permission, get the FCM device token, `PUT /v1/devices/{installId}` with `platform: "android"`. Push is off with a clear Settings note when `google-services.json` is absent.
- [ ] Commit "feat: Android push through Firebase Cloud Messaging"

### Task 10: Release APK, emulator walkthrough, docs

- [ ] Build the release APK (`npm run apk`), install it on the emulator, and capture every tab in light and dark for both cities.
- [ ] Write `mobile/README.md` (run, build, configure API, Firebase, sign-in) and add an "Android app" row to the root `README.md`.
- [ ] Run everything: mobile vitest + tsc, cloud vitest + tsc + synth, and root vitest + tsc + eslint on tracked dirs.
- [ ] Commit "docs(mobile): build and run the Android app"
