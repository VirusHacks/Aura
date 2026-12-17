#!/usr/bin/env bash
# Builds an installable release APK locally (no Expo cloud services).
#   npm run apk                       → production API
#   EXPO_PUBLIC_API_URL=… npm run apk → another server, e.g. http://10.0.2.2:8787
# Needs JDK 17+ (JDK 21 used here) and the Android SDK (API 37).
set -euo pipefail
cd "$(dirname "$0")/.."
export JAVA_HOME="${JAVA_HOME:-/opt/homebrew/opt/openjdk@21}"
export ANDROID_HOME="${ANDROID_HOME:-$HOME/Library/Android/sdk}"
npx expo prebuild -p android --no-install
(cd android && ./gradlew assembleRelease --console=plain)
apk=android/app/build/outputs/apk/release/app-release.apk
echo "APK: $(pwd)/$apk"
