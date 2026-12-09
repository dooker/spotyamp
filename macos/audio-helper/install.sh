#!/bin/bash
# SpotyAmp Audio: build and install the real-spectrum helper (macOS 14.4 or newer), or remove it.
#
#   install.sh          build ~/Applications/SpotyAmp Audio.app and start it at login
#   install.sh remove   stop it and remove the app and the login item
#
# The helper listens to the Spotify app's own audio with a Core Audio process tap. The first time SpotyAmp
# connects, macOS asks to allow "SpotyAmp Audio" to record system audio: allow it, in
# System Settings > Privacy & Security > Screen & System Audio Recording > System Audio Recording Only.
# A rebuild changes the app's signature, so macOS may ask again.
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP="$HOME/Applications/SpotyAmp Audio.app"
BIN="$APP/Contents/MacOS/spotyamp-audio"
LABEL="local.spotyamp.audio"
AGENT="$HOME/Library/LaunchAgents/$LABEL.plist"
LOG="$HOME/Library/Logs/spotyamp-audio.log"

# running = loaded in launchd *and* has a process (a loaded job may be crash-looping)
is_running() {
  launchctl print "gui/$(id -u)/$LABEL" 2>/dev/null | grep -qE '^[[:space:]]*pid = [0-9]+'
}

stop_agent() {
  launchctl bootout "gui/$(id -u)/$LABEL" >/dev/null 2>&1 || true
}

if [ "${1:-}" = "remove" ]; then
  stop_agent
  rm -f "$AGENT"
  rm -rf "$APP"
  echo "SpotyAmp Audio removed. SpotyAmp falls back to its analysis-based spectrum."
  exit 0
fi

major=$(sw_vers -productVersion | cut -d. -f1)
minor=$(sw_vers -productVersion | cut -d. -f2)
if [ "$major" -lt 14 ] || { [ "$major" -eq 14 ] && [ "$minor" -lt 4 ]; }; then
  echo "SpotyAmp Audio needs macOS 14.4 or newer (this Mac has $(sw_vers -productVersion))."
  exit 1
fi
command -v swiftc >/dev/null || { echo "swiftc not found. Install the Command Line Tools: xcode-select --install"; exit 1; }

# Build into a temporary folder first: if the build fails, an installed helper keeps working.
echo "Building SpotyAmp Audio…"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
NEW="$WORK/SpotyAmp Audio.app"
mkdir -p "$NEW/Contents/MacOS"
if ! swiftc -O -swift-version 5 -target "$(uname -m)-apple-macos14.4" "$HERE/main.swift" -o "$NEW/Contents/MacOS/spotyamp-audio"; then
  echo "Build failed (see above); nothing was changed. Updating the Command Line Tools may help:"
  echo "  softwareupdate --list, or xcode-select --install"
  exit 1
fi

cat >"$NEW/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleIdentifier</key><string>$LABEL</string>
  <key>CFBundleName</key><string>SpotyAmp Audio</string>
  <key>CFBundleDisplayName</key><string>SpotyAmp Audio</string>
  <key>CFBundleExecutable</key><string>spotyamp-audio</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>0.1.0</string>
  <key>CFBundleVersion</key><string>1</string>
  <key>LSMinimumSystemVersion</key><string>14.4</string>
  <key>LSUIElement</key><true/>
  <key>NSAudioCaptureUsageDescription</key>
  <string>SpotyAmp Audio listens to the Spotify app's sound to draw a real spectrum analyser in SpotyAmp. Nothing is recorded or stored.</string>
</dict>
</plist>
PLIST

codesign --force --sign - --identifier "$LABEL" "$NEW" >/dev/null

stop_agent
rm -rf "$APP"
mkdir -p "$HOME/Applications" "$HOME/Library/LaunchAgents" "$HOME/Library/Logs"
mv "$NEW" "$APP"

cat >"$AGENT" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key><array><string>$BIN</string></array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ProcessType</key><string>Interactive</string>
  <key>StandardErrorPath</key><string>$LOG</string>
</dict>
</plist>
PLIST

# launchd may still be tearing down the old job: try again for a few seconds
for _ in 1 2 3 4 5; do
  launchctl bootstrap "gui/$(id -u)" "$AGENT" 2>/dev/null && break
  sleep 1
done
sleep 1
if is_running; then
  echo "SpotyAmp Audio is running and starts at login."
  echo "Play something on this computer with SpotyAmp showing. When macOS asks, allow SpotyAmp Audio to record"
  echo "system audio. The visualizer footer then says LIVE AUDIO."
else
  echo "SpotyAmp Audio did not start. See $LOG"
  exit 1
fi
