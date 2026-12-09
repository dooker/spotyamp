-- SpotyAmp Switch: a double-click app that patches Spotify with SpotyAmp, or restores stock Spotify.
-- It exists so macOS can give one small app the "App Management" permission that patching Spotify needs,
-- instead of giving it to Terminal. macos/build-switch-app.sh fills in the path below.
set skin to "__SPOTYAMP_BIN__"
set envp to "export PATH=$HOME/.local/bin:/opt/homebrew/bin:/usr/bin:/bin; "
set logf to "$HOME/.config/spicetify/spotyamp-apply.log"
set patched to (do shell script "test -f /Applications/Spotify.app/Contents/Resources/Apps/xpui/index.html && echo yes || echo no")
if patched is "yes" then
	set r to button returned of (display dialog "SpotyAmp is installed in Spotify." & return & return & "Tip: switch between SpotyAmp and normal Spotify inside Spotify with Ctrl+Alt+W or the equalizer-bars button." buttons {"Cancel", "Remove (stock Spotify)", "Re-apply SpotyAmp"} default button "Re-apply SpotyAmp" with title "SpotyAmp Switch")
	if r is "Remove (stock Spotify)" then
		set cmd to "off"
	else
		set cmd to "install"
	end if
else
	set cmd to "install"
end if
try
	set out to do shell script envp & quoted form of skin & " " & cmd & " 2>&1 | sed $'s/\\x1b\\\\[[0-9;]*m//g' | tee " & logf & "; exit 0"
on error errMsg
	set out to errMsg
end try
if out contains "Cannot write to Spotify" then
	display dialog "macOS blocked the change (App Management)." & return & return & "System Settings > Privacy & Security > App Management: switch on \"SpotyAmp Switch\", then open this app again." buttons {"Open Settings"} default button 1 with title "SpotyAmp Switch"
	do shell script "open 'x-apple.systempreferences:com.apple.preference.security?Privacy_AppBundles'"
end if

if out contains "SpotyAmp is on" then
	display notification "Spotify is restarting." with title "SpotyAmp Switch"
end if
