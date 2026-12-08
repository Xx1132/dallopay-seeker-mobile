#!/usr/bin/env bash
# Launch smoke test for the release APK on an emulator: the app must still be in front 30 s after start,
# with no FATAL EXCEPTION for app.dallopay.seeker. Writes smoke.txt (and crash.txt on failure).
set -uo pipefail
APK="$1"; OUT="${2:-smoke}"; mkdir -p "$OUT"
adb install -r -g "$APK" >/dev/null
adb logcat -c
adb shell monkey -p app.dallopay.seeker -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1
sleep 30
FRONT=$(adb shell dumpsys activity activities | grep -m1 -E 'topResumedActivity|mResumedActivity')
adb logcat -d -b crash > "$OUT/crash.txt" 2>/dev/null
adb exec-out screencap -p > "$OUT/launch.png"
{
  echo "apk: $(basename "$APK")"
  echo "android: $(adb shell getprop ro.build.version.release | tr -d '\r')"
  echo "front after 30 s: $FRONT"
} > "$OUT/smoke.txt"
if echo "$FRONT" | grep -q 'app.dallopay.seeker' && ! grep -q 'Process: app.dallopay.seeker' "$OUT/crash.txt"; then
  echo "PASS: app running, no crash" | tee -a "$OUT/smoke.txt"
else
  echo "FAIL: app not in front or crashed" | tee -a "$OUT/smoke.txt"; cat "$OUT/crash.txt"; exit 1
fi
