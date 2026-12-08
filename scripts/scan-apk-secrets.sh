#!/usr/bin/env bash
# Scans every file inside a built APK for anything that would let the app call CoinGecko itself.
# The app must only know the public proxy URL; the CoinGecko key lives in the Worker secret.
# Usage: scripts/scan-apk-secrets.sh path/to/app.apk [report.txt]
set -euo pipefail
APK="$1"; REPORT="${2:-apk-key-scan.txt}"
WORK="$(mktemp -d)"; trap 'rm -rf "$WORK"' EXIT
unzip -qq -o "$APK" -d "$WORK"
# Hermes bytecode and dex keep string literals as plain bytes, so a byte-level grep sees them.
PATTERNS=(
  'CG-[A-Za-z0-9]{20,}'          # CoinGecko API key format
  'x-cg-pro-api-key'             # Analyst/Pro key header
  'x-cg-demo-api-key'            # Demo key header
  'pro-api\.coingecko\.com'      # direct Pro API host
  '//api\.coingecko\.com'        # direct public/Demo API host
  'COINGECKO_API_KEY'            # the Worker secret's name
)
{
  echo "APK: $(basename "$APK")  sha256: $(sha256sum "$APK" | cut -d' ' -f1)"
  echo "files scanned: $(find "$WORK" -type f | wc -l)  bytes: $(du -sb "$WORK" | cut -f1)"
  echo "scanned at: $(date -u +%Y-%m-%dT%H:%M:%SZ)"
} > "$REPORT"
FAIL=0
for p in "${PATTERNS[@]}"; do
  HITS=$(grep -rEalo --binary-files=text -e "$p" "$WORK" || true)
  if [ -n "$HITS" ]; then
    echo "FOUND  $p  in: $(echo "$HITS" | sed "s#$WORK/##" | tr '\n' ' ')" >> "$REPORT"; FAIL=1
  else
    echo "clean  $p" >> "$REPORT"
  fi
done
# What the app does call: the proxy host must be present.
if grep -rEaq --binary-files=text 'dallopay-seeker-proxy\.[a-z0-9]+\.workers\.dev' "$WORK"; then
  echo "ok     proxy host present (all CoinGecko calls go through it)" >> "$REPORT"
else
  echo "WARN   proxy host not found" >> "$REPORT"
fi
cat "$REPORT"
exit $FAIL
