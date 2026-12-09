#!/bin/bash
# Build "SpotyAmp Switch.app" into ~/Applications. Double-click it to install / re-apply / remove SpotyAmp.
# The first run is blocked by macOS: allow "SpotyAmp Switch" in System Settings > Privacy & Security >
# App Management, then open it again. Rebuilding the app gives it a new signature, so allow it again after a rebuild.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
BIN="$(cd "$HERE/../bin" && pwd)/spotyamp"
OUT="${1:-$HOME/Applications}/SpotyAmp Switch.app"
TMP="$(mktemp -d)"
sed "s#__SPOTYAMP_BIN__#$BIN#" "$HERE/SpotyAmp Switch.applescript" > "$TMP/switch.applescript"
mkdir -p "$(dirname "$OUT")"
rm -rf "$OUT"
osacompile -o "$OUT" "$TMP/switch.applescript"
plutil -replace CFBundleIdentifier -string local.spotyamp.switch "$OUT/Contents/Info.plist"
codesign --force -s - "$OUT" 2>/dev/null
rm -rf "$TMP"
echo "Built: $OUT"
