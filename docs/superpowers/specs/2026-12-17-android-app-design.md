# Aura for Android

Status: agreed in conversation, 17 Dec 2026. Second of three pieces of work
(Mumbai commute → **Android app** → Android sign-in and push), deployed together
at the end.

## Why

Aura works well on a phone browser, but people check the air, and get warned
about it, on their phones, and that is where the market is. A native app can
know where you are, warn you while you walk, and open in one tap.

## What someone does with it

In the first ten seconds: **see the air where I am**. After that, the second
habit: **plan a safer commute**.

- **Air (home tab):** the AQI of the zone you're in (GPS), or of the city
  centre if location is off. It shows:
  - the category and the CPCB health advice;
  - PM2.5, PM10 and NO₂ (model);
  - how the value was obtained (OBSERVED / ESTIMATED / MODELLED / CACHED /
    UNAVAILABLE, the same labels as the website);
  - "updated … ago";
  - the zone's 24 h forecast;
  - city KPIs (average AQI, high-pollution zones, average PM2.5), as on the
    website;
  - a 24 h city trend.
- **Map tab:** a real basemap with every zone drawn as a coloured circle with
  the website's AQI pill. A switch chooses AQI, PM2.5 or PM10. Tapping a zone
  opens a sheet with its details. A button recentres on you.
- **Commute tab:** pick a destination zone and start a trip from where you are.
  The trip card shows the current zone and AQI, elapsed time, exposure and peak.
  A "Poor air ahead" alert offers a cleaner route (fastest vs cleaner, exposure
  reduction, extra minutes) that you can take. You can pause, resume and end
  the trip. Signed out, the tab explains why it needs an account.
- **Zones:** a searchable list of every zone, sorted by AQI, opening the same
  zone detail. It's reached from the Air and Map tabs.
- **Settings:** city (Delhi or Mumbai, remembered), alert threshold, sensitive
  group, look-ahead, appearance (system, light or dark), account, about and data
  sources. The API server setting appears in development builds only.

Both cities work everywhere. In Mumbai, a zone without a fresh value is shown
as UNAVAILABLE (hatched grey, "No fresh reading for this area"), never as
clean air.

## Goals

- A real Android app in `mobile/`, installable as an APK, that talks to the
  deployed backend (production API by default).
- The website's visual language:
  - palette: ink, warm off-white panels, sand background, teal accent;
  - Geist type with spaced-out capital labels;
  - frosted cards, AQI pills, status pills, and the Aura mark and wordmark;
  - a dark theme that mirrors the website's night look.
- It reuses the website's TypeScript unchanged: AQI bands and advice, zone data
  for both cities, geo matching, the city registry, provenance labelling
  (`lib/cities/mumbai-air.ts`) and the API types.
- It stays useful offline: the last snapshot is cached and labelled CACHED.

## Non-goals

- The 3D city on the phone.
- What-if scenarios and the demo mode.
- Background location while the app is closed. Trips track while the app is
  open, and the server pushes alerts. Background tracking is a later step.
- iOS (Expo could build it, but this work is Android only).
- A Play Store listing. The output is an installable APK.

## Anti-goals

- A missing value drawn as clean air, or a model value labelled as measured.
- The website squeezed into a WebView.
- An app that needs a Google Maps API key or any paid service to run.

## Approaches considered

1. **Expo (React Native) + TypeScript (chosen).** It reuses the shared
   TypeScript, gives native screens, maps, location and notifications, and
   builds a local APK with the Android SDK on this machine.
2. **Capacitor wrapping the website.** Rejected: it's the website in a box, and
   the 3D scene is too heavy for phones.
3. **Native Kotlin.** Rejected: the best native feel, but none of the TypeScript
   can be reused and the logic would be maintained twice.

## Design

**Stack.**
- Expo SDK 58 with expo-router (tabs), TypeScript strict, and zustand (as on
  the web).
- MapLibre React Native with OpenFreeMap styles: Positron for light, a dark
  style for dark. Free, and no API key.
- react-native-svg and lucide-react-native icons (the website uses lucide).
- Fonts: Geist and Geist Mono via `@expo-google-fonts`.
- expo-location, expo-notifications, expo-secure-store, and AsyncStorage for
  the cache.
- Built locally with `expo prebuild` + Gradle (JDK 21) into a release APK.

**Shared code.** Metro watches the repo root. `@aura/*` maps to the repo root,
so the app imports `lib/aqi`, `lib/geo`, `lib/cities/*`, `data/*` and `types/*`
directly. Only pure modules are imported (no Next.js, DOM or three.js).

**Data.**
- `GET /v1/air/live?city=` is the snapshot: zones, stations, weather,
  per-zone forecast and sources.
- `GET /v1/air/history?city=&hours=24` is the trend.
- Zone names, anchors and regions come from the bundled shared data, so the
  map and list draw before the network answers.
- Per-zone values and labels come from `zonesFromSnapshot`, as on the website.
- Status:
  - LIVE when the snapshot is under 90 minutes old;
  - CACHED when it is older or loaded from the on-device cache;
  - UNAVAILABLE when there is nothing.
- Refresh on open, on pull-to-refresh, and every 10 minutes while the app is
  in the foreground.
- **Near me:** the nearest zone anchor within the coverage radius
  (`locateGeo`). Outside both cities the app says so and shows the chosen city.

**Commute.** It uses the existing trip API:
- `POST /v1/trips` (with `city`, `origin.geo`, `destinationZoneId`);
- `POST /v1/trips/{id}/events` for location (every 30 s or 75 m while active),
  pause, resume and end;
- `POST /v1/routes/compare`, and `POST /v1/trips/{id}/route` to take the
  cleaner route;
- `GET /v1/trips/active` to restore a trip on reopen.

An alert in a response raises a local notification at once. While signed out,
the tab shows the sign-in prompt.

**Sign-in and push** (the third piece; the app has the screens and calls ready):
- A Cognito "Android" app client with email and password. The app calls Cognito
  directly (InitiateAuth `USER_PASSWORD_AUTH`, SignUp, ConfirmSignUp, refresh),
  as the website's server does.
- The refresh token lives in SecureStore.
- The backend accepts the new client in the JWT authorizer and in
  `/v1/client-config` (`androidClientId`).
- Push uses Firebase Cloud Messaging through an SNS FCM platform application:
  - device registration accepts `platform: "android"` with an FCM token;
  - the notifier sends an FCM payload to Android devices.
- The Firebase project and its `google-services.json` and service-account key
  are the user's to create. The app builds without them, with push off.

**Look.** Text sketch of the Air tab:

```
┌──────────────────────────────┐
│ (≈) AURA        Delhi ▾  ● LIVE │  ← wordmark, city switch, status pill
│ DELHI AIR INTELLIGENCE          │
├──────────────────────────────┤
│ YOU ARE IN · CONNAUGHT PLACE    │  ← eyebrow label
│  ┌─────┐                        │
│  │ 182 │  Moderate              │  ← AQI tile in band colour
│  └─────┘  Breathing discomfort… │  ← CPCB advice
│ OBSERVED · 2 stations · 12 min  │  ← provenance pill
│ PM2.5 88  PM10 160  NO₂ 41 (model)│
├──────────────────────────────┤
│ NEXT 24 H  ▁▂▃▅▆▅▃▂ (forecast)  │
├──────────────────────────────┤
│ CITY AVG AQI | HIGH ZONES | PM2.5 │ ← KPI cards as on the website
├──────────────────────────────┤
│ CITY · LAST 24 H  trend line    │
│ [ See all zones › ]             │
└──────────────────────────────┘
 [ Air ]   [ Map ]   [ Commute ]   [ ⚙ ]
```

## Testing

- Pure logic in `mobile/src/lib` (snapshot → view model, near-me, status, trip
  cadence, API client, cache) is tested with Vitest, test first.
- Screens are verified on the Android emulator: a release APK built locally and
  screenshots of each tab in light and dark.
- The backend parts of sign-in and push are tested in `cloud/test`, test first.

## Left to the builder

- Exact spacing, motion and component structure, within the website's tokens.
- The trip location cadence, within "about every 30 s or 75 m".
