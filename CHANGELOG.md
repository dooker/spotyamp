# Changelog

## Unreleased

Builds are named by date and commit (see About SpotyAmp in the O menu); each line names its issue.

- **About SpotyAmp** in the O menu: the build, who made it with links to GitHub, the keys, and this
  version history, with scrolling credits. `spotyamp install` / `reload` stamp the build. (#13)
- The O menu no longer lists the keyboard keys; they are on About SpotyAmp's Keys tab. (#21)
- The playlist editor's covers are the Media Library's size: 28 px covers in taller rows. (#15)
- Fixed: About SpotyAmp stays on top, and no window shows the Media Library's column header through it. (#20)
- Fixed: double-clicking a song in the playlist editor, or right-click → **Play**, plays it again. If the
  player doesn't move to it (a list older than the playlist, a song already played on a radio), it plays on
  its own. Your Episodes and Liked Songs filtered by an artist no longer list all Liked Songs. (#17)
- Fixed: double-clicking a song in the playlist editor plays it (the first click no longer rebuilds the
  list under the mouse). (#19)
- **MILKDROP** in the Visualizer: 98 MilkDrop presets through butterchurn, with random changes and blends,
  hard cuts on beats, the classic keys, preset name and song title on screen, and full screen on
  double-click. SpotyAmp Audio now also sends both channels' raw samples for it (appended to its frames,
  so older SpotyAmp versions still read them; run `spotyamp audio-on` again to update the helper). (#6)
- Devices window (Spotify Connect) as a pop-up from a new **Playing on** bar in the main window: current
  device and its volume, other devices to switch to, Refresh, This computer, Spotify Connect or Google
  Cast per device, log a device out. The bar turns green while music plays on another device.
- Fixed: **This computer** in the Devices window now moves playback back to the computer.
- Home in the Media Library: Spotify's personalised sections (Made For you, top mixes, More like…), with
  Music / All / Podcasts.
- Pictures for playlists, albums, artists, shows, recently played and search results.
- The equalizer grays out while music plays on another device (it only affects this computer).
- Real spectrum analyser: the optional **SpotyAmp Audio** helper (macOS 14.4+, `spotyamp audio-on`) taps the
  Spotify app's own sound and streams a live FFT and waveform to every visualizer. Falls back to the
  analysis-based spectrum while music plays on another device.
- The Media Library picture always shows the playing item's cover, whatever Now Playing shows and whatever
  is selected in the list.

## 0.1.0 (2026-12-09)

First public version.

- Six windows drawn from scratch: main player, equalizer, playlist editor, media library, Now Playing,
  visualizer. Draggable with snapping, roll-up (window shade), resizable, positions remembered.
- Main player: 7-segment time, scrolling title (or the current lyric line), spectrum / oscilloscope from
  Spotify's audio analysis, bitrate and sample rate, Connect device, seek, volume, Like, shuffle, repeat,
  transport buttons, double size.
- Equalizer wired to Spotify's own 6-band equalizer, with presets.
- Playlist editor for the playing context and the queue; media library with Recently played, Liked Songs,
  Playlists, Albums, Artists, Podcasts, Search, Lyrics, Devices and track info.
- Switch between SpotyAmp and normal Spotify with Ctrl+Alt+W or a top bar button.
- `bin/spotyamp` (install / on / reload / off / status) and the optional macOS SpotyAmp Switch app.
