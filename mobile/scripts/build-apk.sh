#!/usr/bin/env bash
# Builds an installable release APK locally (no Expo cloud services).
#   npm run apk                       → production API
#   EXPO_PUBLIC_API_URL=… npm run apk → another server, e.g. http://10.0.2.2:8787
#   APK_ABIS=arm64-v8a npm run apk  → smaller APK for 64-bit phones only
# Needs JDK 17+ (JDK 21 used here) and the Android SDK (API 37).
# Default ABIs cover real phones (64- and 32-bit ARM); add x86_64 for Intel emulators.
set -euo pipefail
cd "$(dirname "$0")/.."
export JAVA_HOME="${JAVA_HOME:-/opt/homebrew/opt/openjdk@21}"
export ANDROID_HOME="${ANDROID_HOME:-$HOME/Library/Android/sdk}"
npx expo prebuild -p android --no-install
abis="${APK_ABIS:-arm64-v8a,armeabi-v7a}"
(cd android && ./gradlew assembleRelease -PreactNativeArchitectures="$abis" --console=plain)
apk=android/app/build/outputs/apk/release/app-release.apk
echo "APK ($abis): $(pwd)/$apk ($(du -h "$apk" | cut -f1))"
