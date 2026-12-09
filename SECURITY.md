# Security policy

## Reporting a vulnerability

Please **do not open a public issue** for security problems.

Report them privately through GitHub instead:
**Security** tab → **Report a vulnerability** (private vulnerability reporting).

Include what you found and how to reproduce it. You can expect an acknowledgement within a few days.

## Scope

SpotyAmp runs inside the Spotify desktop app with the same access as Spotify's own interface. It talks
only to Spotify, and it stores only its own settings in the app's local storage. Problems in Spicetify or
in the Spotify app itself belong with those projects.

The optional SpotyAmp Audio helper (`macos/audio-helper/`) runs outside Spotify with macOS's "System Audio
Recording" permission. It taps only the Spotify app's sound, keeps nothing, and serves a spectrum on
`127.0.0.1:47823` to Spotify's page only. Ways to make it hear more than Spotify, or to read from it from
another page or computer, are in scope.

## Supported versions

Fixes go to `main`; only the newest version receives them.
