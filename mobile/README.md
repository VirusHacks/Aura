# Aura for Android

The Aura app for Android phones: the air where you are, a map of every zone,
and safer commutes with alerts and cleaner routes, for **Delhi and Mumbai**.
It talks to the same AWS backend as the website and the watch, and reuses the
website's TypeScript (AQI bands and advice, zone data, provenance labels, API
types) rather than copying it.

| Tab | What it does |
|---|---|
| **Air** | The zone you are in (GPS) with its AQI, CPCB health advice, how the value was obtained (OBSERVED / ESTIMATED / MODELLED / CACHED / UNAVAILABLE), PM2.5, PM10, NO₂ (model), the 24 h forecast, city KPIs, the last 24 h and the worst zones. |
| **Map** | Free OpenFreeMap tiles with every zone in its AQI band colour; AQI / PM2.5 / PM10 / NO₂ switch; tap a zone for details. |
| **3D** | The website's 3D city (Delhi or Mumbai), exactly as on the mobile website, inside the app: city kept in step with the app, native loading and offline screens, Android back inside the view. |
| **Commute** | Start a trip from where you are to a destination zone; "poor air" alerts as notifications; compare and take a cleaner route; pause, resume, end. Needs an Aura account. |
| **Settings** | Account, city, appearance (system / day / night), alert threshold, sensitive group, look-ahead, data sources. |

A zone without a fresh value is shown as **UNAVAILABLE**, never as clean air.

## Run it

Requirements: Node 22+, JDK 17+ (JDK 21 used here), the Android SDK with
platform 37 and an emulator or a phone with USB debugging.

```bash
cd mobile
npm install
npm test                 # pure logic (Vitest)
npm run typecheck
npm run lint
npm run android          # debug build + Metro, on the emulator or phone
```

### Installable APK

```bash
npm run apk              # → android/app/build/outputs/apk/release/app-release.apk (64- and 32-bit ARM phones)
adb install -r android/app/build/outputs/apk/release/app-release.apk
```

The release build is signed with the debug key so it installs anywhere for
testing. For the Play Store, create an upload key
([Expo guide](https://docs.expo.dev/guides/local-app-production/)).

### Which server

The app uses the production API (`ap-south-1`) by default. To use the local
backend (`cd cloud && npm run dev`, port 8787):

- build with `EXPO_PUBLIC_API_URL=http://10.0.2.2:8787` (emulator) or your
  computer's LAN address (phone), or
- in a debug build, **Settings → Developer → API server**.

Against the local server, sign-in takes any email (dev tokens, no password check).

## Accounts

Email and password through the Aura Cognito user pool, the same account as the
website and the watch. The app calls Cognito directly with the **Android app
client** (`androidClientId` from `GET /v1/client-config`); until that client is
deployed it falls back to the iPhone client. The refresh token is kept in the
Android Keystore (expo-secure-store); access tokens only in memory.

## Push notifications (Firebase)

Trip alerts always show as notifications while the app is open. To receive
them with the app closed, configure Firebase Cloud Messaging:

1. Create a Firebase project, add an Android app with package `in.aura.app`,
   and save `google-services.json` in `mobile/` (it is git-ignored).
2. Rebuild (`npm run apk`). Settings then says push is on, and the app
   registers its FCM token after sign-in (`PUT /v1/devices/{id}`).
3. Connect the backend: see **Push notifications** in [`../cloud/README.md`](../cloud/README.md).

## How it is built

```text
src/app/      Screens (Expo Router): tabs, zones list and detail, sign-in
src/lib/      Pure logic, tested: city view, near-me, API client, auth, trips, push, formatting
src/store/    State stores (zustand): air, settings, trip — tested
src/state/    App wiring: instances, location, notifications, session, trip tracking
src/ui/       Components in the website's style (panels, AQI pills, status pill, header)
src/theme/    The website's design tokens, day and night
scripts/      APK build, icon rendering from the Aura mark
```

Shared code from the repo root is imported as `@aura/lib/…`, `@aura/data/…`
and `@aura/types/…` (Metro watches only those folders). Only pure modules are
shared: nothing from Next.js, the DOM or three.js.

Expo SDK 58, React Native 0.88, MapLibre React Native 11.

## Known limits

- Trips are tracked while the app is open; background tracking is a later step.
- The 3D tab loads the website's 3D map, so it needs internet. First open downloads about 0.7 MB for Delhi and about 9 MB for Mumbai (cached afterwards); Mumbai is best on phones with 4 GB+ RAM.
- Mumbai trips, alerts and routes need the backend from this release deployed.
