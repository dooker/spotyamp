# SpotyAmp

**A retro Spotify skin: turns the Spotify desktop app into a classic late-90s desktop music player.**

Main window with a 7-segment clock, scrolling title and spectrum analyser, a real equalizer, a playlist
editor, a media library, a Now Playing window and a big visualizer. It runs inside your own Spotify app
and plays through Spotify itself: no developer account, no Client ID, no separate player.

Switch between SpotyAmp and the normal Spotify interface at any time with **Ctrl+Alt+W**, or with the
equalizer-bars button in Spotify's top bar.

> **Ready for macOS only, for now.** SpotyAmp is built and tested on macOS. Windows and Linux support is
> planned but not ready: the skin may run there through Spicetify, but its installer is macOS/Linux
> only, the window layout is made for macOS, and nothing has been tested on those systems yet.

![SpotyAmp running inside the Spotify desktop app: main player, equalizer, playlist editor, media library, Now Playing and visualizer windows](docs/screenshot.jpg)

> Unofficial, fan-made project. Not made, endorsed or supported by Spotify. "Spotify" is a trademark of
> Spotify AB. Winamp is a trademark of its owner; SpotyAmp is inspired by the classic desktop player look
> but contains no Winamp code, skins, images or logos. Everything is drawn from scratch in CSS and canvas.

## Contents

- [What you get](#what-you-get)
- [Switch between SpotyAmp and normal Spotify](#switch-between-spotyamp-and-normal-spotify)
- [Requirements](#requirements)
- [Install](#install) (macOS; untested manual steps for other systems)
- [First run on macOS](#first-run-on-macos-cannot-write-to-spotifys-application-files)
- [Everyday use](#everyday-use)
- [Update SpotyAmp](#update-spotyamp)
- [After Spotify updates itself](#after-spotify-updates-itself)
- [Uninstall](#uninstall)
- [Troubleshooting](#troubleshooting)
- [How it works](#how-it-works) · [Limits](#limits) · [Development](#development) · [License](#license)

## What you get

| Window | What it does |
|---|---|
| **Main player** | 7-segment time (click to show time remaining), scrolling title, spectrum analyser or oscilloscope driven by Spotify's audio analysis of the track, bitrate and sample rate, a **Playing on** bar that lights up green when music plays on another device (click it to choose a device), seek and volume sliders, Like, shuffle, repeat (all / one), previous / play / pause / stop / next, and open (search). |
| **Equalizer** | Spotify's own equalizer: on/off, its 6 bands (60 Hz to 15 kHz, ±12 dB), a curve display and presets (Rock, Metal, Pop, Dance, Classical, Jazz, Bass Boost, Treble Boost, Vocal, Loudness, Small Speakers, Spoken Word). Grays out while music plays on another device, because Spotify's equalizer only shapes this computer's sound; your settings come back when you play here again. |
| **Playlist editor** | The playlist, album, artist or Liked Songs you're playing, numbered, with the current track in white and queued tracks on top. Double-click to play; right-click to queue, like or remove; total and selected time. |
| **Media library** | **Home** (Spotify's own personalised recommendations: Made For you, your top mixes, More like…, with Music / All / Podcasts), Recently played, Liked Songs, Playlists, Albums, Artists, Podcasts, Search, Lyrics, Spotify Connect devices and track info. Every playlist, album, artist and show has its picture; the picture panel shows the selected one, or the playing track. |
| **Now playing** | Big cover art, or synced lyrics that follow the song (click a line to jump to it). |
| **Visualizer** | Bars with falling peaks, mirror, scope and fire modes. Resizable. |
| **Devices** | Spotify Connect, as a pop-up window from the Playing on bar: the current device with its volume, every other device (click to move playback there), Refresh, This computer, and right-click to choose Spotify Connect or Google Cast, or to log a device out. `Esc` closes it. |

Windows move by their title bar and snap to each other and to the screen edges. Double-click a title bar
to roll a window up. The playlist, library, Now Playing and visualizer windows resize from their
bottom-right corner. Window positions are remembered.

**Main window buttons on the left (O A I D V):** Options menu, lyrics in the ticker, track info, double
size, visualization mode. The **O** menu also shows or hides each window and resets the layout.

**Keyboard** (while SpotyAmp is showing): `Z` previous, `X` play, `C` or `Space` pause, `V` stop,
`B` next, `S` shuffle, `R` repeat, `←` `→` seek 5 s, `↑` `↓` volume, `J` search, `L` media library,
`Ctrl+Alt+W` switch to normal Spotify and back.

## Switch between SpotyAmp and normal Spotify

Switching is instant: no restart, and the music keeps playing.

**From SpotyAmp to normal Spotify**, any of these:

1. Press `Ctrl+Alt+W` (on a Mac too: Control, not Command)
2. Click **×** or **_** in the top-right corner of the main SpotyAmp window
3. Click **O** on the left of the main window > **Back to normal Spotify**
4. Right-click a song, album or playlist > **Show in normal Spotify** (opens it there)

**From normal Spotify back to SpotyAmp**, either of these:

1. Press `Ctrl+Alt+W`
2. Click the **equalizer-bars button** on the right side of Spotify's top bar (its tooltip says
   "SpotyAmp (Ctrl+Alt+W)")

Spotify remembers which one you used last and opens in it next time.

## Requirements

- **macOS.** Windows and Linux aren't supported yet (see [Install](#install) if you want to try anyway).
- The **Spotify desktop app**, downloaded from [spotify.com/download](https://www.spotify.com/download/).
  The Microsoft Store version can't be modified. Spotify Free and Premium both work.
- **[Spicetify](https://spicetify.app)**, a separate open-source tool that patches the Spotify desktop app
  so extensions like SpotyAmp can run in it. The steps below install it.
- **git**, to get this repository (or download it as a ZIP from GitHub: **Code > Download ZIP**).

## Install

### macOS (quick install)

1. Install Spicetify with [Homebrew](https://brew.sh):
   ```bash
   brew install spicetify-cli
   ```
2. Get SpotyAmp:
   ```bash
   git clone https://github.com/dooker/spotyamp.git ~/spotyamp
   ```
3. Install it. This copies the extension into Spicetify, patches Spotify and restarts Spotify:
   ```bash
   ~/spotyamp/bin/spotyamp install
   ```
4. If you see **"Cannot write to Spotify's application files"**, follow
   [First run on macOS](#first-run-on-macos-cannot-write-to-spotifys-application-files), then run step 3 again.

Optional: put the `spotyamp` command on your PATH, so you can run it from any folder:

```bash
mkdir -p ~/.local/bin && ln -sf ~/spotyamp/bin/spotyamp ~/.local/bin/spotyamp
```

(`~/.local/bin` has to be on your `PATH`; the examples below call it `spotyamp`.)

### Other systems, by hand (untested)

**Not supported yet.** These steps may work on Windows and Linux, but they haven't been tested. Expect the
default window layout to overlap Spotify's own window buttons on Windows (**O** menu > **Reset window
layout** won't fix that yet; drag the windows instead). Issues with what you find are welcome.

1. Install Spicetify by following [Spicetify's installation guide](https://spicetify.app/docs/getting-started)
   for your system, and run Spotify once after installing it.
2. Download this repository (git clone, or **Code > Download ZIP** on GitHub and unzip it).
3. Copy the extension into Spicetify's Extensions folder:
   - macOS / Linux:
     ```bash
     cp extension/spotyamp.js "$(spicetify path userdata)/Extensions/"
     ```
   - Windows (PowerShell):
     ```powershell
     Copy-Item extension\spotyamp.js "$(spicetify path userdata)\Extensions\"
     ```
4. Turn it on and apply. SpotyAmp draws its own windows, so the theme's CSS and colours are switched off:
   ```bash
   spicetify config extensions spotyamp.js inject_css 0 replace_colors 0
   spicetify backup apply
   ```
   If Spicetify says a backup already exists, run `spicetify apply` instead.

Spotify restarts and opens in SpotyAmp.

## First run on macOS: "Cannot write to Spotify's application files"

Recent macOS versions protect apps from being changed by other apps (**App Management**). Spicetify has
to change Spotify's files, so macOS asks once:

1. Open **System Settings > Privacy & Security > App Management**.
2. Switch on the app you ran the command from (Terminal, iTerm, …). If it isn't listed, add it with **+**.
3. Quit and reopen that app, then run the install command again.

**Rather not give Terminal that permission?** Build a small double-click app and allow only that one:

```bash
~/spotyamp/macos/build-switch-app.sh
```

This puts **SpotyAmp Switch** in `~/Applications`. Open it once: macOS blocks it and adds it to the App
Management list. Switch it on there and open it again. Later it offers **Re-apply SpotyAmp** (after a
Spotify update) or **Remove (stock Spotify)**. If you rebuild the app, allow it again: it has a new
signature.

## Everyday use

| You want to | Do this |
|---|---|
| Switch between SpotyAmp and normal Spotify | `Ctrl+Alt+W` (more ways: [Switch](#switch-between-spotyamp-and-normal-spotify)) |
| Open a song, album or playlist in normal Spotify | Right-click it > **Show in normal Spotify** (switch back with `Ctrl+Alt+W`) |
| Show or hide a window, reset the layout | **O** button on the main window |
| Play on another device (TV, speaker, phone) | Click the **Playing on** bar in the main window, then the device |
| See what is installed | `spotyamp status` |

## Update SpotyAmp

```bash
cd ~/spotyamp && git pull && bin/spotyamp install
```

By hand: copy the new `extension/spotyamp.js` into Spicetify's Extensions folder again and run
`spicetify apply`.

## After Spotify updates itself

A Spotify update replaces the patched files, so Spotify opens in its normal interface without SpotyAmp.
Re-apply it:

```bash
spotyamp on
```

If Spicetify reports that the backup is outdated or the Spotify version changed, run
`spicetify backup apply` (that saves a fresh backup of the new Spotify and patches it again).

## Uninstall

- **Turn SpotyAmp off but keep Spicetify:**
  ```bash
  spicetify config extensions spotyamp.js-
  spicetify apply
  ```
- **Back to completely stock Spotify** (removes all Spicetify changes):
  ```bash
  spotyamp off
  ```
  (this runs `spicetify restore`)
- Then you can delete the `spotyamp` folder, the `~/.local/bin/spotyamp` link, the SpotyAmp Switch app,
  and Spicetify itself (`brew uninstall spicetify-cli` on macOS).

## Troubleshooting

| Problem | Fix |
|---|---|
| "Cannot write to Spotify's application files" | [First run on macOS](#first-run-on-macos-cannot-write-to-spotifys-application-files) |
| Spotify opens in its normal interface | Press `Ctrl+Alt+W`. If nothing happens, run `spotyamp status`, then `spotyamp on` |
| Blank or broken Spotify window after a Spotify update | `spicetify backup apply` |
| Windows are off screen or overlap | **O** menu > **Reset window layout** |
| The equalizer has no effect | It only affects playback on this computer. When you play on a Connect device (TV, speaker, phone), the device's own sound settings apply |
| No lyrics | Not every song has lyrics on Spotify; the **SYNCED** light shows when they follow the song |
| Something else broke after a Spotify update | Spotify changes its internal interfaces now and then. Run `spotyamp on`, and [open an issue](https://github.com/dooker/spotyamp/issues) if it still fails |

## How it works

`extension/spotyamp.js` is one plain JavaScript file, with no build step and no dependencies. Spicetify loads
it into the Spotify app, where it draws the six windows on top of Spotify's own interface and talks to
the player through the interfaces Spotify's desktop app uses itself (exposed by Spicetify as
`Spicetify.Player` and `Spicetify.Platform`):

- playback, seek, volume, shuffle, repeat, like: `Spicetify.Player`
- queue and current context: `PlayerAPI`; playlists: `PlaylistAPI`; library and Liked Songs: `LibraryAPI`
- equalizer: `EqualizerAPI`; devices: `ConnectAPI`; recently played: `RecentlyPlayedAPI`
- search, albums and artists: Spotify's GraphQL queries via `Spicetify.GraphQL`
- lyrics and the audio analysis behind the spectrum: Spotify's own endpoints via `Spicetify.CosmosAsync`

Nothing is sent anywhere other than Spotify, and SpotyAmp stores only its own settings (window
positions, chosen modes) in the Spotify app's local storage, under keys starting with `spotyamp:`.

| Path | What it is |
|---|---|
| `extension/spotyamp.js` | The skin: every window, its drawing and its wiring to Spotify |
| `bin/spotyamp` | `install`, `on`, `reload`, `off`, `status` (macOS and Linux shell script) |
| `macos/` | Source and build script of the optional SpotyAmp Switch app |
| `docs/` | README screenshot |

## Limits

- **Spectrum**: Spotify doesn't expose the audio itself to extensions, so the analyser is computed from
  Spotify's per-track audio analysis (loudness and pitch per segment). It moves with the music, but it is
  not a live FFT. Podcasts and local files have no analysis and get a generic animation.
- **Equalizer**: Spotify's equalizer has 6 bands, so SpotyAmp shows 6, not the classic 10. It only
  affects playback on this computer, not on Connect devices.
- **Devices**: Jams (group sessions) and the sleep timer for other devices aren't in the Devices window;
  use normal Spotify for those.

## Development

1. Edit `extension/spotyamp.js`.
2. Load your change into Spotify (copies the file and restarts Spotify):
   ```bash
   bin/spotyamp reload
   ```
3. To inspect SpotyAmp with Chrome DevTools, start Spotify with a debug port, open
   `http://127.0.0.1:9229` in Chrome and pick the `xpui` page:
   ```bash
   open -a Spotify --args --remote-debugging-port=9229
   ```
   Quit Spotify and start it normally when you're done: the port lets local programs control Spotify.
   `window.SpotyAmp` gives access to SpotyAmp's state in the console.

Issues and pull requests are welcome. Keep it to original code and artwork: please don't add code,
images or skins copied from other players.

## License

[MIT](LICENSE) © 2026 Ingmar Ross. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for the tools
SpotyAmp relies on and the trademarks mentioned here.
