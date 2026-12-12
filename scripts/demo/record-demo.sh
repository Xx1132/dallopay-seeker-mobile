#!/usr/bin/env bash
# Records the demo (v1.4: + the wallet ranking scene) on a real Android emulator (GitHub Actions), one screenrecord clip per scene.
# Needs: adb with one emulator, maestro on PATH, APK and fakewallet APK paths. Writes to $OUT.
set -uo pipefail
APK="$1"; WALLET="$2"; OUT="${3:-demo-out}"
mkdir -p "$OUT/clips" "$OUT/shots"
OUT="$(cd "$OUT" && pwd)"
LOG="$OUT/scenes.tsv"; : > "$LOG"
T0=$(date +%s.%N)
since() { awk -v a="$(date +%s.%N)" -v b="$T0" 'BEGIN { printf "%.1f", a - b }'; }
note() { printf '%s\t%s\n' "$(since)" "$*" | tee -a "$LOG"; }

adb install -r -g "$WALLET" >/dev/null && note "installed fakewallet"
adb install -r -g "$APK" >/dev/null && note "installed app $(basename "$APK")"
adb shell pm grant app.dallopay.seeker android.permission.POST_NOTIFICATIONS 2>/dev/null || true
adb shell pm grant app.dallopay.seeker android.permission.CAMERA 2>/dev/null || true
adb shell settings put system screen_off_timeout 1800000
adb shell svc power stayon true
# Start the fake wallet once so it creates its keypair before the first MWA request
adb shell monkey -p com.solana.mobilewalletadapter.fakewallet -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1; sleep 6
adb shell input keyevent KEYCODE_HOME; sleep 2
adb logcat -c
save_logs() {
  adb logcat -d > "$OUT/logcat.txt" 2>/dev/null
  adb logcat -d -b crash > "$OUT/crash.txt" 2>/dev/null
  grep -E "ReactNativeJS|AndroidRuntime|FATAL|Expo|SoLoader" "$OUT/logcat.txt" | tail -400 > "$OUT/logcat-app.txt"
}
trap save_logs EXIT
if [ "${QUICK:-0}" = "1" ]; then
  # launch check only: start the app, wait, report whether it is still in front
  adb shell monkey -p app.dallopay.seeker -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1; sleep 25
  adb exec-out screencap -p > "$OUT/shots/quick-launch.png"
  note "front: $(adb shell dumpsys activity activities | grep -m1 -E 'mResumedActivity|topResumedActivity')"
  exit 0
fi

nfc_tap() { # the intent Android delivers when a tag with this NDEF URI record is tapped
  adb shell am force-stop app.dallopay.seeker; sleep 1
  adb shell "am start -W -a android.nfc.action.NDEF_DISCOVERED -d 'dallopay://pay?to=lorena.skr&amount=12000&currency=krw&asset=SOL&label=Seoul%20Coffee%20(NFC%20tag)&memo=DLP-NFC-1' -n app.dallopay.seeker/.MainActivity" >/dev/null
  sleep 2
}

PROXY=https://dallopay-seeker-proxy.nanna5934.workers.dev
rug_link() { # opens checkout paying with a token launched minutes ago that the guard blocks right now
  # The newest pool alone is not always blocked (2026-12-08: one scored 70 and passed), so the
  # recorder walks CoinGecko new_pools through the same /guard the app calls and takes the
  # first token it blocks. The pick and its score go into scenes.tsv.
  local pick
  pick=$(python3 - "$PROXY" <<'PY'
import json, sys, urllib.request
proxy = sys.argv[1]
def get(url):
    return json.load(urllib.request.urlopen(urllib.request.Request(url, headers={'accept': 'application/json', 'user-agent': 'dallopay-demo-recorder/1.0'}), timeout=20))
seen = set()
for p in get(proxy + '/cg/onchain/networks/solana/new_pools').get('data', []):
    mint = p['relationships']['base_token']['data']['id'].replace('solana_', '')
    if mint in seen or mint.startswith('So111111'):
        continue
    seen.add(mint)
    d = get(f'{proxy}/guard?mint={mint}&amount_usd=8.5')
    if d.get('verdict') == 'BLOCK':
        print(mint, d.get('score'), (d.get('token') or {}).get('symbol', '?'), p['attributes'].get('pool_created_at'))
        break
    if len(seen) >= 12:
        break
PY
)
  note "rug pick: ${pick:-none}"
  [ -n "$pick" ] || return 0
  adb shell "am start -W -a android.intent.action.VIEW -d 'dallopay://pay?to=7xWpyaeUtWPA3SddcUeqkNZnRsSsfYQAuQDPCWidoPhb&amount=12000&currency=krw&label=Seoul%20Coffee&memo=DLP-RUG&paywith=${pick%% *}' app.dallopay.seeker" >/dev/null
  sleep 2
}

rank_link() { # v1.4: a plain checkout (no paywith), so the wallet ranking picks the way to pay
  adb shell "am start -W -a android.intent.action.VIEW -d 'dallopay://pay?to=7xWpyaeUtWPA3SddcUeqkNZnRsSsfYQAuQDPCWidoPhb&amount=4500&currency=krw&label=Seoul%20Coffee&memo=DLP-RANK' app.dallopay.seeker" >/dev/null
  sleep 2
}

scene() { # scene <name> <flow...>; records one clip while the flows run
  local name="$1"; shift
  adb shell rm -f /sdcard/clip.mp4
  adb shell screenrecord --bit-rate 8000000 --time-limit 175 /sdcard/clip.mp4 & local rec=$!
  sleep 1.5
  note "start $name"
  local ok=0
  for f in "$@"; do
    if [ "${f:0:1}" = "!" ]; then eval "${f:1}"; continue; fi
    maestro test ".maestro/demo/$f" >> "$OUT/maestro.log" 2>&1 || { ok=1; note "flow failed: $f"; }
    for d in . .maestro/demo .maestro; do mv -f "$d"/[0-9][0-9]-*.png "$OUT/shots/" 2>/dev/null || true; done
  done
  sleep 1.5
  note "end $name (status $ok)"
  adb shell pkill -INT screenrecord; wait $rec 2>/dev/null; sleep 2
  adb pull /sdcard/clip.mp4 "$OUT/clips/$name.mp4" >/dev/null 2>&1 && note "clip $name"
  adb exec-out screencap -p > "$OUT/shots/end-$name.png"
  return $ok
}

scene 01-connect 01-connect.yaml
scene 02-sign 02-sign.yaml
scene 03-notification 03-notify.yaml "!adb shell cmd statusbar expand-notifications; sleep 3" 03b-open-notification.yaml
scene 04a-rank "!rank_link" 04a-rank.yaml
scene 04-rugpull "!rug_link" 04-rugpull.yaml
scene 05-skr 05-skr.yaml
# NFC: the emulator has no radio, so adb sends the intent Android sends when a DalloPay tag is tapped
scene 06-nfc 06a-scan.yaml "!nfc_tap" 06b-nfc.yaml
scene 07-merchant 07-merchant.yaml
# Offline: the banner and the warning feedback
adb shell rm -f /sdcard/clip.mp4
adb shell screenrecord --bit-rate 8000000 --time-limit 30 /sdcard/clip.mp4 & rec=$!
sleep 1.5; note "start 08-offline"
adb shell svc wifi disable; adb shell svc data disable; sleep 9
adb exec-out screencap -p > "$OUT/shots/18-offline.png"
adb shell svc wifi enable; adb shell svc data enable; sleep 6
note "end 08-offline"
adb shell pkill -INT screenrecord; wait $rec 2>/dev/null; sleep 2
adb pull /sdcard/clip.mp4 "$OUT/clips/08-offline.mp4" >/dev/null 2>&1 && note "clip 08-offline"
# Stills for the README and the deck (not filmed), captured with adb after each step
still() { maestro test ".maestro/demo/$1" >> "$OUT/maestro.log" 2>&1 || note "flow failed: $1"; adb exec-out screencap -p > "$OUT/shots/$2.png"; }
still 09a-token-check.yaml 19-token-check
still 09b-scan.yaml 20-scan
still 09c-home.yaml 21-home
adb shell dumpsys package app.dallopay.seeker | grep -E "versionName|versionCode" | head -2 | tee -a "$LOG"
adb shell getprop ro.build.version.release | sed 's/^/android /' | tee -a "$LOG"
exit 0
